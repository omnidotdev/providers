// src/graphql/queryLimits.ts
import { GraphQLError, Kind, visit } from "graphql";
var DEFAULT_MAX_PAGE_SIZE = 100;
var DEFAULT_MAX_COST = 1000;
var DEFAULT_MAX_TOKENS = 1000;
var ROWLESS_CONNECTION_FIELDS = new Set([
  "totalCount",
  "pageInfo",
  "__typename"
]);
var positiveInt = (value, fallback) => value !== undefined && Number.isInteger(value) && value > 0 ? value : fallback;
var resolveMaxCost = (maxCost) => {
  if (Number.isFinite(maxCost) && maxCost > 0)
    return maxCost;
  console.warn(`GraphQL maxCost ${maxCost} is not a positive number, using the default query cost limit of ${DEFAULT_MAX_COST}`);
  return DEFAULT_MAX_COST;
};
var resolveMaxTokens = (maxTokens) => {
  if (maxTokens === false)
    return null;
  if (maxTokens === undefined)
    return DEFAULT_MAX_TOKENS;
  if (Number.isInteger(maxTokens) && maxTokens > 0)
    return maxTokens;
  console.warn(`GraphQL maxTokens ${maxTokens} is not a positive integer, using the default token limit of ${DEFAULT_MAX_TOKENS}`);
  return DEFAULT_MAX_TOKENS;
};
var resolvePageSizes = (config) => {
  const maxPageSize = positiveInt(config.maxPageSize, DEFAULT_MAX_PAGE_SIZE);
  const defaultPageSize = Math.min(positiveInt(config.defaultPageSize, maxPageSize), maxPageSize);
  return { maxPageSize, defaultPageSize };
};
var selectOperation = (document, operationName) => {
  const operations = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
  if (operationName) {
    return operations.find((op) => op.name?.value === operationName);
  }
  return operations.length === 1 ? operations[0] : undefined;
};
var fragmentsOf = (document) => new Map(document.definitions.filter((d) => d.kind === Kind.FRAGMENT_DEFINITION).map((d) => [d.name.value, d]));
var spreadsOf = (selectionSet) => {
  const names = new Set;
  const collect = (set) => {
    for (const selection of set.selections) {
      if (selection.kind === Kind.FRAGMENT_SPREAD)
        names.add(selection.name.value);
      else if (selection.selectionSet)
        collect(selection.selectionSet);
    }
  };
  collect(selectionSet);
  return names;
};
var hasFragmentCycle = (fragments) => {
  const state = new Map;
  const cyclesFrom = (name) => {
    const seen = state.get(name);
    if (seen)
      return seen === "open";
    const fragment = fragments.get(name);
    if (!fragment)
      return false;
    state.set(name, "open");
    for (const next of spreadsOf(fragment.selectionSet))
      if (cyclesFrom(next))
        return true;
    state.set(name, "done");
    return false;
  };
  for (const name of fragments.keys())
    if (cyclesFrom(name))
      return true;
  return false;
};
var fragmentKey = (name, type) => `${name}\x00${type?.name ?? ""}`;
var variablesWithDefaults = (operation, variables) => {
  const values = { ...variables };
  for (const definition of operation.variableDefinitions ?? []) {
    const name = definition.variable.name.value;
    if (values[name] === undefined && definition.defaultValue) {
      values[name] = definition.defaultValue.kind === Kind.INT ? Number(definition.defaultValue.value) : null;
    }
  }
  return values;
};
var intArg = (field, name, variables) => {
  const arg = field.arguments?.find((a) => a.name.value === name);
  if (!arg)
    return null;
  if (arg.value.kind === Kind.INT)
    return Number(arg.value.value);
  if (arg.value.kind === Kind.VARIABLE) {
    const value = variables[arg.value.name.value];
    return typeof value === "number" ? value : null;
  }
  return null;
};
var fieldDefinition = (parentType, name) => parentType && ("getFields" in parentType) && !("parseValue" in parentType) ? parentType.getFields()[name] : undefined;
var namedType = (type) => {
  let named = type;
  while ("ofType" in named)
    named = named.ofType;
  return named;
};
var narrowType = (schema, typeName, fallback) => (schema && typeName ? schema.getType(typeName) : undefined) ?? fallback;
var rootType = (schema, operation) => {
  if (!schema)
    return;
  if (operation.operation === "mutation")
    return schema.getMutationType() ?? undefined;
  if (operation.operation === "subscription")
    return schema.getSubscriptionType() ?? undefined;
  return schema.getQueryType() ?? undefined;
};
var walkFields = (operation, fragments, schema, onField) => {
  const walked = new Set;
  const walk = (selectionSet, parentType) => {
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        const definition = fieldDefinition(parentType, selection.name.value);
        onField({ field: selection, parentType, definition });
        if (selection.selectionSet) {
          walk(selection.selectionSet, definition ? namedType(definition.type) : undefined);
        }
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        walk(selection.selectionSet, narrowType(schema, selection.typeCondition?.name.value, parentType));
      } else {
        const fragment = fragments.get(selection.name.value);
        if (!fragment)
          continue;
        const type = narrowType(schema, fragment.typeCondition.name.value, parentType);
        const key = fragmentKey(selection.name.value, type);
        if (walked.has(key))
          continue;
        walked.add(key);
        walk(fragment.selectionSet, type);
      }
    }
  };
  walk(operation.selectionSet, rootType(schema, operation));
};
var takesFirst = (definition) => !!definition?.args.some((a) => a.name === "first");
var isPaginated = ({ field, definition }, hasSchema) => {
  if (hasSchema)
    return takesFirst(definition);
  if (field.arguments?.some((a) => a.name.value === "first" || a.name.value === "last"))
    return true;
  return !!field.selectionSet?.selections.some((s) => s.kind === Kind.FIELD && (s.name.value === "nodes" || s.name.value === "edges"));
};
var pageSizeOf = (field, variables, maxPageSize, defaultPageSize) => {
  const sizes = [
    intArg(field, "first", variables),
    intArg(field, "last", variables)
  ].filter((n) => n !== null);
  if (!sizes.length)
    return defaultPageSize;
  return Math.max(Math.min(...sizes, maxPageSize), 0);
};
var computeQueryCost = (document, options = {}) => {
  const operation = selectOperation(document, options.operationName);
  if (!operation)
    return null;
  const fragments = fragmentsOf(document);
  if (hasFragmentCycle(fragments))
    return Number.POSITIVE_INFINITY;
  const { schema } = options;
  const { maxPageSize, defaultPageSize } = resolvePageSizes(options);
  const objectCost = options.objectCost ?? 2;
  const scalarCost = options.scalarCost ?? 1;
  const depthCostFactor = options.depthCostFactor ?? 1.5;
  const ignoreIntrospection = options.ignoreIntrospection ?? true;
  const variables = variablesWithDefaults(operation, options.variables);
  const fragmentCosts = new Map;
  const fragmentRows = new Map;
  const selectionCost = (selectionSet, parentType) => {
    let cost = 0;
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        cost += fieldCost(selection, parentType);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        cost += selectionCost(selection.selectionSet, narrowType(schema, selection.typeCondition?.name.value, parentType));
      } else {
        const fragment = fragments.get(selection.name.value);
        if (!fragment)
          continue;
        const type = narrowType(schema, fragment.typeCondition.name.value, parentType);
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
  const readsRows = (selectionSet) => selectionSet.selections.some((selection) => {
    if (selection.kind === Kind.FIELD)
      return !ROWLESS_CONNECTION_FIELDS.has(selection.name.value);
    if (selection.kind === Kind.INLINE_FRAGMENT)
      return readsRows(selection.selectionSet);
    const name = selection.name.value;
    const fragment = fragments.get(name);
    if (!fragment)
      return false;
    let rows = fragmentRows.get(name);
    if (rows === undefined) {
      rows = readsRows(fragment.selectionSet);
      fragmentRows.set(name, rows);
    }
    return rows;
  });
  const fieldCost = (field, parentType) => {
    const name = field.name.value;
    if (ignoreIntrospection && (name === "__schema" || name === "__type"))
      return 0;
    if (!field.selectionSet)
      return scalarCost;
    const definition = fieldDefinition(parentType, name);
    const childType = definition ? namedType(definition.type) : undefined;
    const rows = isPaginated({ field, parentType, definition }, !!schema) && readsRows(field.selectionSet) ? Math.max(pageSizeOf(field, variables, maxPageSize, defaultPageSize), 1) : 1;
    return (objectCost + depthCostFactor * selectionCost(field.selectionSet, childType)) * rows;
  };
  return selectionCost(operation.selectionSet, rootType(schema, operation));
};
var REFUSED = { status: 400 };
var MAX_REWRITES_PER_DOCUMENT = 32;
var createPlanner = () => {
  const cache = new WeakMap;
  return (schema, document, operationName) => {
    let bySchema = cache.get(schema);
    if (!bySchema) {
      bySchema = new WeakMap;
      cache.set(schema, bySchema);
    }
    let byOperation = bySchema.get(document);
    if (!byOperation) {
      byOperation = new Map;
      bySchema.set(document, byOperation);
    }
    const key = operationName ?? "";
    const cached = byOperation.get(key);
    if (cached !== undefined)
      return cached;
    const operation = selectOperation(document, operationName);
    let plan = null;
    if (operation) {
      const fragments = fragmentsOf(document);
      const sites = [];
      const seen = new Set;
      walkFields(operation, fragments, schema, (visit) => {
        const { field, parentType, definition } = visit;
        if (seen.has(field) || !isPaginated(visit, true))
          return;
        seen.add(field);
        sites.push({
          field,
          label: `${parentType?.name ?? "?"}.${field.name.value}`,
          takesFirst: takesFirst(definition)
        });
      });
      plan = {
        operation,
        cyclic: hasFragmentCycle(fragments),
        sites,
        rewrites: new Map
      };
    }
    byOperation.set(key, plan);
    return plan;
  };
};
var withDefaultPageSize = (document, fields, pageSize) => visit(document, {
  Field(node) {
    if (!fields.has(node))
      return;
    const first = {
      kind: Kind.ARGUMENT,
      name: { kind: Kind.NAME, value: "first" },
      value: { kind: Kind.INT, value: String(pageSize) }
    };
    return {
      ...node,
      arguments: [
        ...(node.arguments ?? []).filter((a) => a.name.value !== "first"),
        first
      ]
    };
  }
});
var createQueryLimitsPlugin = (config) => {
  const maxCost = resolveMaxCost(config.maxCost);
  const maxTokens = resolveMaxTokens(config.maxTokens);
  const { maxPageSize, defaultPageSize } = resolvePageSizes(config);
  const planFor = createPlanner();
  const enforce = (args) => {
    const { schema, document, operationName, variableValues } = args;
    const plan = planFor(schema, document, operationName);
    if (!plan)
      return { document };
    if (plan.cyclic) {
      return {
        errors: [
          new GraphQLError("Fragments must not spread each other in a cycle", {
            extensions: { code: "GRAPHQL_VALIDATION_FAILED", http: REFUSED }
          })
        ]
      };
    }
    const variables = variablesWithDefaults(plan.operation, variableValues);
    const errors = [];
    const needDefault = [];
    plan.sites.forEach((site, index) => {
      const first = intArg(site.field, "first", variables);
      const last = intArg(site.field, "last", variables);
      for (const [name, value] of [
        ["first", first],
        ["last", last]
      ]) {
        if (value !== null && (value < 0 || value > maxPageSize)) {
          errors.push(new GraphQLError(`\`${name}\` on ${site.label} must be between 0 and ${maxPageSize}, got ${value}. Request more rows a page at a time with \`after: pageInfo.endCursor\``, {
            nodes: [site.field],
            extensions: {
              code: "PAGE_SIZE_LIMIT",
              maxPageSize,
              http: REFUSED
            }
          }));
        }
      }
      if (first === null && last === null && site.takesFirst)
        needDefault.push(index);
    });
    if (errors.length)
      return { errors };
    const cost = computeQueryCost(document, {
      schema,
      operationName,
      variables: variableValues,
      maxPageSize,
      defaultPageSize,
      objectCost: config.objectCost,
      scalarCost: config.scalarCost,
      depthCostFactor: config.depthCostFactor,
      ignoreIntrospection: config.ignoreIntrospection
    });
    if (cost !== null && !(cost <= maxCost)) {
      const found = Number.isFinite(cost) ? Math.ceil(cost) : "more";
      return {
        errors: [
          new GraphQLError(`Query Cost limit of ${maxCost} exceeded, found ${found}. Request fewer rows per page (\`first\`) or fewer fields`, {
            extensions: { code: "QUERY_COST_LIMIT", maxCost, http: REFUSED }
          })
        ]
      };
    }
    if (!needDefault.length)
      return { document };
    const key = needDefault.join(",");
    const cached = plan.rewrites.get(key);
    if (cached)
      return { document: cached };
    const rewritten = withDefaultPageSize(document, new Set(needDefault.map((i) => plan.sites[i].field)), defaultPageSize);
    if (plan.rewrites.size < MAX_REWRITES_PER_DOCUMENT)
      plan.rewrites.set(key, rewritten);
    return { document: rewritten };
  };
  return {
    onParse({ parseFn, setParseFn }) {
      if (maxTokens === null)
        return;
      setParseFn((source, options) => parseFn(source, {
        ...options,
        maxTokens: Math.min(options?.maxTokens ?? maxTokens, maxTokens)
      }));
    },
    onExecute({ args, setResultAndStopExecution }) {
      const result = enforce(args);
      if (result.errors)
        setResultAndStopExecution({ errors: result.errors });
      else
        args.document = result.document;
    },
    onSubscribe({ args, setResultAndStopExecution }) {
      const result = enforce(args);
      if (result.errors)
        setResultAndStopExecution({ errors: result.errors });
      else
        args.document = result.document;
    }
  };
};
export {
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_MAX_TOKENS,
  computeQueryCost,
  createQueryLimitsPlugin
};
