import { GraphQLError, Kind, visit } from "graphql";

import type { Plugin } from "@envelop/types";
import type {
  ArgumentNode,
  DocumentNode,
  ExecutionArgs,
  FieldNode,
  FragmentDefinitionNode,
  GraphQLField,
  GraphQLNamedType,
  GraphQLOutputType,
  GraphQLSchema,
  OperationDefinitionNode,
  SelectionSetNode,
} from "graphql";

/**
 * Largest page a paginated list field may return in one request. Fleet UIs
 * show 10 to 50 rows per page, so 100 leaves room for pickers and batch views
 * while keeping one page's database work and response size small. Anything
 * that needs more pages through `after` and `pageInfo.endCursor`. An API can
 * raise or lower it with `maxPageSize`
 */
const DEFAULT_MAX_PAGE_SIZE = 100;

/**
 * Cost limit used when `maxCost` is not a positive finite number. Services
 * pass `+process.env.X!`, which is NaN when the variable is unset, and a NaN
 * limit lets every query through, so fall back to this instead
 */
const DEFAULT_MAX_COST = 1000;

/**
 * Most lexical tokens a GraphQL document may hold, applied as it is parsed.
 * GraphQL validation runs before any other check and is quadratic in the
 * fields one selection set repeats, so an unbounded document is the cheapest
 * way to stall a server: a 59 KB run of one repeated field cost about 30 s of
 * CPU. The fleet's largest operation (with its fragments) is about 300
 * tokens, and graphql-armor's own token limit defaults to 1000 too
 */
const DEFAULT_MAX_TOKENS = 1000;

type QueryLimitsConfig = {
  /** Most a single operation may cost, see `computeQueryCost` */
  maxCost: number;
  /**
   * Most lexical tokens a document may hold; a larger one fails to parse.
   * Defaults to `DEFAULT_MAX_TOKENS` (1000). `false` turns the limit off, for
   * an API that applies its own
   */
  maxTokens?: number | false;
  /**
   * Largest `first`/`last` a paginated field accepts; larger values are
   * refused. Defaults to `DEFAULT_MAX_PAGE_SIZE` (100)
   */
  maxPageSize?: number;
  /**
   * Page size applied to a paginated field queried with neither `first` nor
   * `last`, so an unpaginated query can never read a whole table. Defaults to
   * `maxPageSize`, which keeps existing unpaginated reads of small lists whole
   */
  defaultPageSize?: number;
  objectCost?: number;
  scalarCost?: number;
  depthCostFactor?: number;
  ignoreIntrospection?: boolean;
};

type CostOptions = {
  /** Paginated fields are read from the schema when given, else by shape */
  schema?: GraphQLSchema;
  /** Operation to price; required when the document holds several */
  operationName?: string | null;
  /** Variable values sent with the operation */
  variables?: Record<string, unknown> | null;
  maxPageSize?: number;
  defaultPageSize?: number;
  objectCost?: number;
  scalarCost?: number;
  depthCostFactor?: number;
  ignoreIntrospection?: boolean;
};

type Variables = Record<string, unknown>;

/** Connection fields that return no rows of the list itself */
const ROWLESS_CONNECTION_FIELDS = new Set([
  "totalCount",
  "pageInfo",
  "__typename",
]);

/** A positive integer setting, or the fallback when unset or malformed */
const positiveInt = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;

/**
 * Resolve the configured cost limit, failing closed to `DEFAULT_MAX_COST`
 * when it is missing or malformed (NaN, Infinity, zero or negative)
 */
const resolveMaxCost = (maxCost: number): number => {
  if (Number.isFinite(maxCost) && maxCost > 0) return maxCost;

  console.warn(
    `GraphQL maxCost ${maxCost} is not a positive number, using the default query cost limit of ${DEFAULT_MAX_COST}`,
  );

  return DEFAULT_MAX_COST;
};

/**
 * Resolve the token limit: `false` turns it off, and a missing or malformed
 * value (NaN, zero, negative, fractional) fails closed to `DEFAULT_MAX_TOKENS`
 * @returns The limit, or `null` when it is off
 */
const resolveMaxTokens = (maxTokens: number | false | undefined) => {
  if (maxTokens === false) return null;
  if (maxTokens === undefined) return DEFAULT_MAX_TOKENS;
  if (Number.isInteger(maxTokens) && maxTokens > 0) return maxTokens;

  console.warn(
    `GraphQL maxTokens ${maxTokens} is not a positive integer, using the default token limit of ${DEFAULT_MAX_TOKENS}`,
  );

  return DEFAULT_MAX_TOKENS;
};

/** Resolve the page size settings, keeping the default within the max */
const resolvePageSizes = (config: {
  maxPageSize?: number;
  defaultPageSize?: number;
}) => {
  const maxPageSize = positiveInt(config.maxPageSize, DEFAULT_MAX_PAGE_SIZE);
  const defaultPageSize = Math.min(
    positiveInt(config.defaultPageSize, maxPageSize),
    maxPageSize,
  );

  return { maxPageSize, defaultPageSize };
};

/** The operation an execution runs, as GraphQL picks it */
const selectOperation = (
  document: DocumentNode,
  operationName?: string | null,
): OperationDefinitionNode | undefined => {
  const operations = document.definitions.filter(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION,
  );

  if (operationName) {
    return operations.find((op) => op.name?.value === operationName);
  }

  return operations.length === 1 ? operations[0] : undefined;
};

type Fragments = Map<string, FragmentDefinitionNode>;

const fragmentsOf = (document: DocumentNode): Fragments =>
  new Map(
    document.definitions
      .filter(
        (d): d is FragmentDefinitionNode => d.kind === Kind.FRAGMENT_DEFINITION,
      )
      .map((d) => [d.name.value, d]),
  );

/** Names of the fragments a selection set spreads, at any depth below it */
const spreadsOf = (selectionSet: SelectionSetNode): Set<string> => {
  const names = new Set<string>();

  const collect = (set: SelectionSetNode) => {
    for (const selection of set.selections) {
      if (selection.kind === Kind.FRAGMENT_SPREAD)
        names.add(selection.name.value);
      else if (selection.selectionSet) collect(selection.selectionSet);
    }
  };

  collect(selectionSet);

  return names;
};

/**
 * Whether any fragment spreads itself, directly or through other fragments.
 * GraphQL validation refuses such a document, but these limits must not
 * depend on running after it, so each fragment is checked once here
 */
const hasFragmentCycle = (fragments: Fragments): boolean => {
  const state = new Map<string, "open" | "done">();

  const cyclesFrom = (name: string): boolean => {
    const seen = state.get(name);

    if (seen) return seen === "open";

    const fragment = fragments.get(name);

    if (!fragment) return false;

    state.set(name, "open");

    for (const next of spreadsOf(fragment.selectionSet))
      if (cyclesFrom(next)) return true;

    state.set(name, "done");

    return false;
  };

  for (const name of fragments.keys()) if (cyclesFrom(name)) return true;

  return false;
};

/** Memo key for a fragment read as a given type */
const fragmentKey = (name: string, type: GraphQLNamedType | undefined) =>
  `${name}\u0000${type?.name ?? ""}`;

/** Variable values with the operation's declared defaults filled in */
const variablesWithDefaults = (
  operation: OperationDefinitionNode,
  variables: Variables | null | undefined,
): Variables => {
  const values: Variables = { ...variables };

  for (const definition of operation.variableDefinitions ?? []) {
    const name = definition.variable.name.value;

    if (values[name] === undefined && definition.defaultValue) {
      values[name] =
        definition.defaultValue.kind === Kind.INT
          ? Number(definition.defaultValue.value)
          : null;
    }
  }

  return values;
};

/**
 * A `first`/`last` argument's value: a number when one is given, `null` when
 * the argument is omitted, null, or not a number (GraphQL coercion reports
 * the latter itself)
 */
const intArg = (
  field: FieldNode,
  name: "first" | "last",
  variables: Variables,
): number | null => {
  const arg = field.arguments?.find((a) => a.name.value === name);

  if (!arg) return null;

  if (arg.value.kind === Kind.INT) return Number(arg.value.value);

  if (arg.value.kind === Kind.VARIABLE) {
    const value = variables[arg.value.name.value];

    return typeof value === "number" ? value : null;
  }

  return null;
};

type FieldVisit = {
  field: FieldNode;
  parentType: GraphQLNamedType | undefined;
  definition: GraphQLField<unknown, unknown> | undefined;
};

/**
 * The schema definition of a field selected on a type, if known. Duck-typed
 * rather than `isObjectType`, whose `instanceof` check throws when the schema
 * was built by another graphql copy than the one this module resolves
 */
const fieldDefinition = (
  parentType: GraphQLNamedType | undefined,
  name: string,
): GraphQLField<unknown, unknown> | undefined =>
  parentType && "getFields" in parentType && !("parseValue" in parentType)
    ? (
        parentType.getFields() as Record<
          string,
          GraphQLField<unknown, unknown> | undefined
        >
      )[name]
    : undefined;

/** A type with its list and non-null wrappers removed */
const namedType = (type: GraphQLOutputType): GraphQLNamedType => {
  let named: GraphQLOutputType = type;

  while ("ofType" in named) named = named.ofType;

  return named;
};

/** Type a fragment narrows to, falling back to the enclosing type */
const narrowType = (
  schema: GraphQLSchema | undefined,
  typeName: string | undefined,
  fallback: GraphQLNamedType | undefined,
) => (schema && typeName ? schema.getType(typeName) : undefined) ?? fallback;

const rootType = (
  schema: GraphQLSchema | undefined,
  operation: OperationDefinitionNode,
) => {
  if (!schema) return undefined;

  if (operation.operation === "mutation")
    return schema.getMutationType() ?? undefined;

  if (operation.operation === "subscription")
    return schema.getSubscriptionType() ?? undefined;

  return schema.getQueryType() ?? undefined;
};

/**
 * Visit every field an operation selects, through fragments, with its parent
 * type and schema definition when a schema is given. Each fragment is walked
 * once per type it is read as, however often it is spread, so the walk is
 * linear in the document's size (a field reached again through another spread
 * is the same node, with the same parent type)
 */
const walkFields = (
  operation: OperationDefinitionNode,
  fragments: Fragments,
  schema: GraphQLSchema | undefined,
  onField: (visit: FieldVisit) => void,
) => {
  const walked = new Set<string>();

  const walk = (
    selectionSet: SelectionSetNode,
    parentType: GraphQLNamedType | undefined,
  ) => {
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        const definition = fieldDefinition(parentType, selection.name.value);

        onField({ field: selection, parentType, definition });

        if (selection.selectionSet) {
          walk(
            selection.selectionSet,
            definition ? namedType(definition.type) : undefined,
          );
        }
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        walk(
          selection.selectionSet,
          narrowType(schema, selection.typeCondition?.name.value, parentType),
        );
      } else {
        const fragment = fragments.get(selection.name.value);

        if (!fragment) continue;

        const type = narrowType(
          schema,
          fragment.typeCondition.name.value,
          parentType,
        );
        const key = fragmentKey(selection.name.value, type);

        // also ends a cycle, which is a validation error
        if (walked.has(key)) continue;

        walked.add(key);
        walk(fragment.selectionSet, type);
      }
    }
  };

  walk(operation.selectionSet, rootType(schema, operation));
};

/** Whether a field takes `first`, per the schema */
const takesFirst = (definition: GraphQLField<unknown, unknown> | undefined) =>
  !!definition?.args.some((a) => a.name === "first");

/**
 * Whether a field returns a page of rows: it takes `first` per the schema,
 * or without a schema, it is called with `first`/`last` or selects the
 * connection shape (`nodes`/`edges`)
 */
const isPaginated = ({ field, definition }: FieldVisit, hasSchema: boolean) => {
  if (hasSchema) return takesFirst(definition);

  if (
    field.arguments?.some(
      (a) => a.name.value === "first" || a.name.value === "last",
    )
  )
    return true;

  return !!field.selectionSet?.selections.some(
    (s) =>
      s.kind === Kind.FIELD &&
      (s.name.value === "nodes" || s.name.value === "edges"),
  );
};

/**
 * Rows a paginated field reads: the smaller of `first`/`last` when given
 * (capped at the max page size, since a larger value is refused), else the
 * default page size
 */
const pageSizeOf = (
  field: FieldNode,
  variables: Variables,
  maxPageSize: number,
  defaultPageSize: number,
) => {
  const sizes = [
    intArg(field, "first", variables),
    intArg(field, "last", variables),
  ].filter((n): n is number => n !== null);

  if (!sizes.length) return defaultPageSize;

  return Math.max(Math.min(...sizes, maxPageSize), 0);
};

/**
 * Price an operation. Every field costs `scalarCost` (1), or, with a
 * selection, `objectCost` (2) plus `depthCostFactor` (1.5) times each
 * selected field's cost, all times the number of rows it reads: a paginated
 * field reads `first`/`last` rows, taken from the variables when they are
 * variables, or the default page size when neither is given (a connection
 * selecting only `totalCount`/`pageInfo` reads no rows). Fragments are
 * priced like the same selection written inline, and each one is priced
 * once and reused at every spread, so pricing takes time linear in the
 * document's size however its fragments multiply out. Unlike graphql-armor's
 * cost limit, which counts a `first` passed as a variable (or left out) as
 * one row, the list size is always priced
 * @returns The operation's cost (`Infinity` when its fragments spread each
 * other in a cycle, which GraphQL never runs), or `null` when the document
 * has no such operation
 */
const computeQueryCost = (
  document: DocumentNode,
  options: CostOptions = {},
): number | null => {
  const operation = selectOperation(document, options.operationName);

  if (!operation) return null;

  const fragments = fragmentsOf(document);

  if (hasFragmentCycle(fragments)) return Number.POSITIVE_INFINITY;

  const { schema } = options;
  const { maxPageSize, defaultPageSize } = resolvePageSizes(options);
  const objectCost = options.objectCost ?? 2;
  const scalarCost = options.scalarCost ?? 1;
  const depthCostFactor = options.depthCostFactor ?? 1.5;
  const ignoreIntrospection = options.ignoreIntrospection ?? true;
  const variables = variablesWithDefaults(operation, options.variables);

  // with no cycles, a fragment's cost depends only on the type it is read as
  const fragmentCosts = new Map<string, number>();
  const fragmentRows = new Map<string, boolean>();

  const selectionCost = (
    selectionSet: SelectionSetNode,
    parentType: GraphQLNamedType | undefined,
  ): number => {
    let cost = 0;

    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        cost += fieldCost(selection, parentType);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        cost += selectionCost(
          selection.selectionSet,
          narrowType(schema, selection.typeCondition?.name.value, parentType),
        );
      } else {
        const fragment = fragments.get(selection.name.value);

        if (!fragment) continue;

        const type = narrowType(
          schema,
          fragment.typeCondition.name.value,
          parentType,
        );
        const key = fragmentKey(selection.name.value, type);
        let fragmentCost = fragmentCosts.get(key);

        if (fragmentCost === undefined) {
          fragmentCost = selectionCost(fragment.selectionSet, type);
          fragmentCosts.set(key, fragmentCost);
        }

        cost += fragmentCost;
      }
    }

    return cost;
  };

  /**
   * Whether a selection returns rows: a connection selecting only its
   * `totalCount` or `pageInfo` reads none (Postgres counts them), so its
   * cost is not multiplied by the page size
   */
  const readsRows = (selectionSet: SelectionSetNode): boolean =>
    selectionSet.selections.some((selection) => {
      if (selection.kind === Kind.FIELD)
        return !ROWLESS_CONNECTION_FIELDS.has(selection.name.value);

      if (selection.kind === Kind.INLINE_FRAGMENT)
        return readsRows(selection.selectionSet);

      const name = selection.name.value;
      const fragment = fragments.get(name);

      if (!fragment) return false;

      let rows = fragmentRows.get(name);

      if (rows === undefined) {
        rows = readsRows(fragment.selectionSet);
        fragmentRows.set(name, rows);
      }

      return rows;
    });

  const fieldCost = (
    field: FieldNode,
    parentType: GraphQLNamedType | undefined,
  ): number => {
    const name = field.name.value;

    if (ignoreIntrospection && (name === "__schema" || name === "__type"))
      return 0;

    if (!field.selectionSet) return scalarCost;

    const definition = fieldDefinition(parentType, name);
    const childType = definition ? namedType(definition.type) : undefined;
    const rows =
      isPaginated({ field, parentType, definition }, !!schema) &&
      readsRows(field.selectionSet)
        ? Math.max(
            pageSizeOf(field, variables, maxPageSize, defaultPageSize),
            1,
          )
        : 1;

    return (
      (objectCost +
        depthCostFactor * selectionCost(field.selectionSet, childType)) *
      rows
    );
  };

  return selectionCost(operation.selectionSet, rootType(schema, operation));
};

/** A paginated field in an operation, found once per document */
type Site = {
  field: FieldNode;
  label: string;
  takesFirst: boolean;
};

type Plan = {
  operation: OperationDefinitionNode;
  /** Whether the document's fragments spread each other in a cycle */
  cyclic: boolean;
  sites: Site[];
  /** Rewritten documents, keyed by the sites that got the default page size */
  rewrites: Map<string, DocumentNode>;
};

/**
 * HTTP status for a refused request: a client error, so clients and proxies
 * do not retry it the way they would a 5xx (GraphQL Yoga reads it off the
 * error's `http` extension)
 */
const REFUSED = { status: 400 };

/** Distinct default page size patterns cached per document */
const MAX_REWRITES_PER_DOCUMENT = 32;

/**
 * Find an operation's paginated fields once per document (Yoga's parser cache
 * hands back the same document object for the same query text)
 */
const createPlanner = () => {
  const cache = new WeakMap<
    GraphQLSchema,
    WeakMap<DocumentNode, Map<string, Plan | null>>
  >();

  return (
    schema: GraphQLSchema,
    document: DocumentNode,
    operationName: string | null | undefined,
  ): Plan | null => {
    let bySchema = cache.get(schema);

    if (!bySchema) {
      bySchema = new WeakMap();
      cache.set(schema, bySchema);
    }

    let byOperation = bySchema.get(document);

    if (!byOperation) {
      byOperation = new Map();
      bySchema.set(document, byOperation);
    }

    const key = operationName ?? "";
    const cached = byOperation.get(key);

    if (cached !== undefined) return cached;

    const operation = selectOperation(document, operationName);
    let plan: Plan | null = null;

    if (operation) {
      const fragments = fragmentsOf(document);
      const sites: Site[] = [];
      const seen = new Set<FieldNode>();

      walkFields(operation, fragments, schema, (visit) => {
        const { field, parentType, definition } = visit;

        if (seen.has(field) || !isPaginated(visit, true)) return;

        seen.add(field);
        sites.push({
          field,
          label: `${parentType?.name ?? "?"}.${field.name.value}`,
          takesFirst: takesFirst(definition),
        });
      });

      plan = {
        operation,
        cyclic: hasFragmentCycle(fragments),
        sites,
        rewrites: new Map(),
      };
    }

    byOperation.set(key, plan);

    return plan;
  };
};

/** Give each listed field `first: <pageSize>` in place of any null `first` */
const withDefaultPageSize = (
  document: DocumentNode,
  fields: Set<FieldNode>,
  pageSize: number,
): DocumentNode =>
  visit(document, {
    Field(node) {
      if (!fields.has(node)) return undefined;

      const first: ArgumentNode = {
        kind: Kind.ARGUMENT,
        name: { kind: Kind.NAME, value: "first" },
        value: { kind: Kind.INT, value: String(pageSize) },
      };

      return {
        ...node,
        arguments: [
          ...(node.arguments ?? []).filter((a) => a.name.value !== "first"),
          first,
        ],
      };
    },
  });

type Enforced =
  | { errors: GraphQLError[] }
  | { errors?: undefined; document: DocumentNode };

/**
 * Create the query limits plugin: it refuses a document over `maxTokens` as it
 * is parsed (before validation, whose cost grows with the document), refuses
 * a `first`/`last` over the max page size, gives every paginated field queried
 * with neither the default page size, and refuses an operation whose cost
 * (`computeQueryCost`, list sizes read from the request's variables) is over
 * `maxCost`. Page sizes and cost are checked at execution, where variables are
 * known, so a `first` passed as a variable is held to the same limits as one
 * written inline
 * @param config - Token, cost and page size settings
 * @returns Envelop plugin
 */
const createQueryLimitsPlugin = (config: QueryLimitsConfig): Plugin => {
  const maxCost = resolveMaxCost(config.maxCost);
  const maxTokens = resolveMaxTokens(config.maxTokens);
  const { maxPageSize, defaultPageSize } = resolvePageSizes(config);
  const planFor = createPlanner();

  const enforce = (args: ExecutionArgs): Enforced => {
    const { schema, document, operationName, variableValues } = args;
    const plan = planFor(schema, document, operationName);

    // no such operation: let execution report it
    if (!plan) return { document };

    if (plan.cyclic) {
      return {
        errors: [
          new GraphQLError("Fragments must not spread each other in a cycle", {
            extensions: { code: "GRAPHQL_VALIDATION_FAILED", http: REFUSED },
          }),
        ],
      };
    }

    const variables = variablesWithDefaults(plan.operation, variableValues);
    const errors: GraphQLError[] = [];
    const needDefault: number[] = [];

    plan.sites.forEach((site, index) => {
      const first = intArg(site.field, "first", variables);
      const last = intArg(site.field, "last", variables);

      for (const [name, value] of [
        ["first", first],
        ["last", last],
      ] as const) {
        if (value !== null && (value < 0 || value > maxPageSize)) {
          errors.push(
            new GraphQLError(
              `\`${name}\` on ${site.label} must be between 0 and ${maxPageSize}, got ${value}. Request more rows a page at a time with \`after: pageInfo.endCursor\``,
              {
                nodes: [site.field],
                extensions: {
                  code: "PAGE_SIZE_LIMIT",
                  maxPageSize,
                  http: REFUSED,
                },
              },
            ),
          );
        }
      }

      if (first === null && last === null && site.takesFirst)
        needDefault.push(index);
    });

    if (errors.length) return { errors };

    const cost = computeQueryCost(document, {
      schema,
      operationName,
      variables: variableValues,
      maxPageSize,
      defaultPageSize,
      objectCost: config.objectCost,
      scalarCost: config.scalarCost,
      depthCostFactor: config.depthCostFactor,
      ignoreIntrospection: config.ignoreIntrospection,
    });

    // `!(cost <= maxCost)` also refuses a NaN cost
    if (cost !== null && !(cost <= maxCost)) {
      const found = Number.isFinite(cost) ? Math.ceil(cost) : "more";

      return {
        errors: [
          new GraphQLError(
            `Query Cost limit of ${maxCost} exceeded, found ${found}. Request fewer rows per page (\`first\`) or fewer fields`,
            {
              extensions: { code: "QUERY_COST_LIMIT", maxCost, http: REFUSED },
            },
          ),
        ],
      };
    }

    if (!needDefault.length) return { document };

    const key = needDefault.join(",");
    const cached = plan.rewrites.get(key);

    if (cached) return { document: cached };

    const rewritten = withDefaultPageSize(
      document,
      new Set(needDefault.map((i) => plan.sites[i]!.field)),
      defaultPageSize,
    );

    if (plan.rewrites.size < MAX_REWRITES_PER_DOCUMENT)
      plan.rewrites.set(key, rewritten);

    return { document: rewritten };
  };

  return {
    onParse({ parseFn, setParseFn }) {
      if (maxTokens === null) return;

      // wraps whatever parser is in place (a parse cache, another plugin's
      // parser), keeping a lower limit one of them already asks for
      setParseFn((source, options) =>
        parseFn(source, {
          ...options,
          maxTokens: Math.min(options?.maxTokens ?? maxTokens, maxTokens),
        }),
      );
    },
    onExecute({ args, setResultAndStopExecution }) {
      const result = enforce(args);

      if (result.errors) setResultAndStopExecution({ errors: result.errors });
      // execution reads the document off these args after every hook ran
      else args.document = result.document;
    },
    onSubscribe({ args, setResultAndStopExecution }) {
      const result = enforce(args);

      if (result.errors) setResultAndStopExecution({ errors: result.errors });
      else args.document = result.document;
    },
  };
};

export type { CostOptions, QueryLimitsConfig };
export {
  DEFAULT_MAX_COST,
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_MAX_TOKENS,
  computeQueryCost,
  createQueryLimitsPlugin,
};
