import {
  GraphQLBoolean,
  GraphQLInputObjectType,
  GraphQLList,
  getNamedType,
  getNullableType,
} from "graphql";

import type { GraphQLInputType, GraphQLSchema } from "graphql";

/**
 * Relation filters a schema may expose, keyed `<Type>.<field>` (e.g.
 * `Post.author`, `User.authoredPosts`), each with the reason it is safe.
 *
 * A relation filter runs its own subquery against the related table, outside
 * any `wrapPlans` or scope plugin on the root connection. List an edge only
 * when its source and target rows have identical visibility for every caller
 * (e.g. both scoped to the same workspace by construction, with no finer
 * visibility inside it), and say so in the reason. Pass the same object to
 * `createNoRelationFiltersPlugin` and to `assertNoUnlistedRelationFilters`
 */
export type RelationFilterWhitelist = Readonly<Record<string, string>>;

/**
 * One relation-filter edge in a generated schema.
 */
export type RelationFilterEdge = {
  /** `<Type>.<field>`, the key used in a `RelationFilterWhitelist` */
  key: string;
  /** Table type whose filter carries the edge, e.g. `Post` */
  type: string;
  /** Relation field name, e.g. `author` */
  field: string;
  /** Related table type, e.g. `User` (`null` when only an exists flag remains) */
  target: string | null;
  /** `true` for a backward one-to-many edge (`some`/`every`/`none`) */
  many: boolean;
  /** Every filter field the edge adds, e.g. `["author", "authorExists"]` */
  fields: string[];
};

export type RelationFilterViolation = {
  /**
   * `unlisted`: exposed by the schema but missing from the whitelist.
   * `stale`: whitelisted but no longer exposed.
   * `missing-reason`: whitelisted with an empty reason.
   */
  kind: "unlisted" | "stale" | "missing-reason";
  key: string;
  edge?: RelationFilterEdge;
};

const LOGICAL_FIELDS = new Set(["and", "or", "not"]);

const FILTER_SUFFIX = "Filter";

/**
 * A table filter type is `<Type>Filter` whose `and` field takes a list of
 * itself, the shape the connection filter plugin gives every table filter
 */
const isTableFilter = (
  type: unknown,
): type is GraphQLInputObjectType & { name: `${string}Filter` } => {
  if (
    !(type instanceof GraphQLInputObjectType) ||
    !type.name.endsWith(FILTER_SUFFIX)
  )
    return false;

  const and = type.getFields().and;

  if (!and) return false;

  const list = getNullableType(and.type);

  return list instanceof GraphQLList && getNamedType(list) === type;
};

/**
 * A many filter (`<Type>ToMany<Target>Filter`) carries `some`/`every`/`none`,
 * each taking the target's table filter
 */
const manyFilterTarget = (
  type: GraphQLInputType,
): GraphQLInputObjectType | null => {
  const named = getNamedType(type);

  if (!(named instanceof GraphQLInputObjectType) || isTableFilter(named))
    return null;

  const fields = named.getFields();
  const quantifiers = ["some", "every", "none"]
    .map((name) => fields[name])
    .filter((field) => field !== undefined);

  if (!quantifiers.length) return null;

  const targets = new Set(quantifiers.map((field) => getNamedType(field.type)));
  const [target] = targets;

  return targets.size === 1 && isTableFilter(target) ? target : null;
};

const typeOf = (filterName: string) =>
  filterName.slice(0, -FILTER_SUFFIX.length);

/**
 * List every relation-filter edge the schema exposes: forward and backward
 * single relations (`author: UserFilter`), backward many relations
 * (`authoredPosts: PostToManyPostFilter` with `some`/`every`/`none`), and
 * their `...Exists`/`...Exist` flags.
 */
export const findRelationFilters = (
  schema: GraphQLSchema,
): RelationFilterEdge[] => {
  const edges: RelationFilterEdge[] = [];

  for (const filter of Object.values(schema.getTypeMap())) {
    if (!isTableFilter(filter)) continue;

    const type = typeOf(filter.name);
    const byField = new Map<string, RelationFilterEdge>();
    const flags: string[] = [];

    for (const field of Object.values(filter.getFields())) {
      if (LOGICAL_FIELDS.has(field.name)) continue;

      // Column filters use operator inputs (`BooleanFilter`); a bare Boolean
      // is a relation's exists flag
      if (getNullableType(field.type) === GraphQLBoolean) {
        flags.push(field.name);
        continue;
      }

      const nullable = getNullableType(field.type);

      if (nullable instanceof GraphQLList) continue;

      const many = manyFilterTarget(field.type);

      if (many) {
        byField.set(field.name, {
          key: `${type}.${field.name}`,
          type,
          field: field.name,
          target: typeOf(many.name),
          many: true,
          fields: [field.name],
        });
        continue;
      }

      if (isTableFilter(nullable))
        byField.set(field.name, {
          key: `${type}.${field.name}`,
          type,
          field: field.name,
          target: typeOf(nullable.name),
          many: false,
          fields: [field.name],
        });
    }

    for (const flag of flags) {
      const base = flag.replace(/Exists?$/, "");
      const edge = byField.get(base);

      if (edge) {
        edge.fields.push(flag);
        continue;
      }

      // An exists flag without its relation field still reveals existence
      byField.set(base, {
        key: `${type}.${base}`,
        type,
        field: base,
        target: null,
        many: flag.endsWith("Exist"),
        fields: [flag],
      });
    }

    edges.push(...byField.values());
  }

  return edges.sort((a, b) => a.key.localeCompare(b.key));
};

/**
 * Compare the schema's relation filters against the whitelist.
 *
 * Returns every edge that is exposed but not whitelisted, whitelisted but gone
 * (so the whitelist stays an accurate record), or whitelisted without a
 * reason. An empty array means the schema exposes exactly the reviewed edges.
 */
export const auditRelationFilters = (
  schema: GraphQLSchema,
  whitelist: RelationFilterWhitelist = {},
): RelationFilterViolation[] => {
  const edges = findRelationFilters(schema);
  const exposed = new Set(edges.map((edge) => edge.key));
  const violations: RelationFilterViolation[] = [];

  for (const edge of edges) {
    const reason = whitelist[edge.key];

    if (reason === undefined)
      violations.push({ kind: "unlisted", key: edge.key, edge });
    else if (!reason.trim())
      violations.push({ kind: "missing-reason", key: edge.key, edge });
  }

  for (const key of Object.keys(whitelist).sort()) {
    if (!exposed.has(key)) violations.push({ kind: "stale", key });
  }

  return violations;
};

/**
 * Render violations as a readable failure message.
 */
export const formatRelationFilterViolations = (
  violations: RelationFilterViolation[],
): string => {
  const lines = violations.map(({ kind, key, edge }) => {
    const target = edge?.target
      ? ` -> ${edge.many ? `[${edge.target}]` : edge.target}`
      : "";
    const fields = edge ? ` (${edge.fields.join(", ")})` : "";

    if (kind === "unlisted")
      return `  + ${key}${target}${fields}: relation filter not on the whitelist (remove it with NoRelationFiltersPlugin, or whitelist it only if both sides have identical visibility for every caller)`;
    if (kind === "stale")
      return `  - ${key}: whitelisted but no longer exposed (remove it)`;

    return `  ! ${key}${target}: whitelisted without a reason`;
  });

  return `GraphQL schema exposes relation filters outside the whitelist:\n${lines.join("\n")}`;
};

/**
 * Throw unless every relation filter the schema exposes is whitelisted, with
 * a reason, and every whitelisted edge still exists. Call it from a test
 * against the committed `schema.graphql`, so a new foreign key cannot quietly
 * reopen a relation filter.
 */
export const assertNoUnlistedRelationFilters = (
  schema: GraphQLSchema,
  whitelist: RelationFilterWhitelist = {},
): void => {
  const violations = auditRelationFilters(schema, whitelist);

  if (violations.length)
    throw new Error(formatRelationFilterViolations(violations));
};
