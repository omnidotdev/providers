var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/graphql-surface/index.ts
var { readFileSync } = __require("node:fs");
import { GraphQLObjectType, buildSchema, getNamedType as getNamedType2 } from "graphql";

// src/graphql-surface/relationFilters.ts
import {
  GraphQLBoolean,
  GraphQLInputObjectType,
  GraphQLList,
  getNamedType,
  getNullableType
} from "graphql";
var LOGICAL_FIELDS = new Set(["and", "or", "not"]);
var FILTER_SUFFIX = "Filter";
var isTableFilter = (type) => {
  if (!(type instanceof GraphQLInputObjectType) || !type.name.endsWith(FILTER_SUFFIX))
    return false;
  const and = type.getFields().and;
  if (!and)
    return false;
  const list = getNullableType(and.type);
  return list instanceof GraphQLList && getNamedType(list) === type;
};
var manyFilterTarget = (type) => {
  const named = getNamedType(type);
  if (!(named instanceof GraphQLInputObjectType) || isTableFilter(named))
    return null;
  const fields = named.getFields();
  const quantifiers = ["some", "every", "none"].map((name) => fields[name]).filter((field) => field !== undefined);
  if (!quantifiers.length)
    return null;
  const targets = new Set(quantifiers.map((field) => getNamedType(field.type)));
  const [target] = targets;
  return targets.size === 1 && isTableFilter(target) ? target : null;
};
var typeOf = (filterName) => filterName.slice(0, -FILTER_SUFFIX.length);
var findRelationFilters = (schema) => {
  const edges = [];
  for (const filter of Object.values(schema.getTypeMap())) {
    if (!isTableFilter(filter))
      continue;
    const type = typeOf(filter.name);
    const byField = new Map;
    const flags = [];
    for (const field of Object.values(filter.getFields())) {
      if (LOGICAL_FIELDS.has(field.name))
        continue;
      if (getNullableType(field.type) === GraphQLBoolean) {
        flags.push(field.name);
        continue;
      }
      const nullable = getNullableType(field.type);
      if (nullable instanceof GraphQLList)
        continue;
      const many = manyFilterTarget(field.type);
      if (many) {
        byField.set(field.name, {
          key: `${type}.${field.name}`,
          type,
          field: field.name,
          target: typeOf(many.name),
          many: true,
          fields: [field.name]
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
          fields: [field.name]
        });
    }
    for (const flag of flags) {
      const base = flag.replace(/Exists?$/, "");
      const edge = byField.get(base);
      if (edge) {
        edge.fields.push(flag);
        continue;
      }
      byField.set(base, {
        key: `${type}.${base}`,
        type,
        field: base,
        target: null,
        many: flag.endsWith("Exist"),
        fields: [flag]
      });
    }
    edges.push(...byField.values());
  }
  return edges.sort((a, b) => a.key.localeCompare(b.key));
};
var auditRelationFilters = (schema, whitelist = {}) => {
  const edges = findRelationFilters(schema);
  const exposed = new Set(edges.map((edge) => edge.key));
  const violations = [];
  for (const edge of edges) {
    const reason = whitelist[edge.key];
    if (reason === undefined)
      violations.push({ kind: "unlisted", key: edge.key, edge });
    else if (!reason.trim())
      violations.push({ kind: "missing-reason", key: edge.key, edge });
  }
  for (const key of Object.keys(whitelist).sort()) {
    if (!exposed.has(key))
      violations.push({ kind: "stale", key });
  }
  return violations;
};
var formatRelationFilterViolations = (violations) => {
  const lines = violations.map(({ kind, key, edge }) => {
    const target = edge?.target ? ` -> ${edge.many ? `[${edge.target}]` : edge.target}` : "";
    const fields = edge ? ` (${edge.fields.join(", ")})` : "";
    if (kind === "unlisted")
      return `  + ${key}${target}${fields}: relation filter not on the whitelist (remove it with NoRelationFiltersPlugin, or whitelist it only if both sides have identical visibility for every caller)`;
    if (kind === "stale")
      return `  - ${key}: whitelisted but no longer exposed (remove it)`;
    return `  ! ${key}${target}: whitelisted without a reason`;
  });
  return `GraphQL schema exposes relation filters outside the whitelist:
${lines.join(`
`)}`;
};
var assertNoUnlistedRelationFilters = (schema, whitelist = {}) => {
  const violations = auditRelationFilters(schema, whitelist);
  if (violations.length)
    throw new Error(formatRelationFilterViolations(violations));
};

// src/graphql-surface/index.ts
var ROOTS = ["Query", "Mutation", "Subscription"];
var DEFAULT_EXEMPT = {
  Query: ["query", "nodeId"]
};
var rootFields = (schema, root) => {
  const type = root === "Query" ? schema.getQueryType() : root === "Mutation" ? schema.getMutationType() : schema.getSubscriptionType();
  return type?.getFields() ?? {};
};
var loadSchema = (sdlOrPath) => {
  const sdl = sdlOrPath.trimEnd().endsWith(".graphql") ? readFileSync(sdlOrPath, "utf-8") : sdlOrPath;
  return buildSchema(sdl);
};
var listRootFields = (schema) => ({
  Query: Object.keys(rootFields(schema, "Query")).sort(),
  Mutation: Object.keys(rootFields(schema, "Mutation")).sort(),
  Subscription: Object.keys(rootFields(schema, "Subscription")).sort()
});
var auditSchemaSurface = (schema, policy, options = {}) => {
  const exempt = options.exempt ?? DEFAULT_EXEMPT;
  const violations = [];
  for (const root of ROOTS) {
    const exposed = Object.keys(rootFields(schema, root));
    const reviewed = policy[root] ?? {};
    const skip = new Set(exempt[root] ?? []);
    for (const field of exposed) {
      if (skip.has(field))
        continue;
      const rule = reviewed[field];
      if (rule === undefined)
        violations.push({ kind: "unreviewed", root, field });
      else if (!rule.trim())
        violations.push({ kind: "missing-rule", root, field });
    }
    for (const field of Object.keys(reviewed)) {
      if (!exposed.includes(field))
        violations.push({ kind: "stale", root, field });
    }
  }
  return violations;
};
var formatSchemaSurfaceViolations = (violations) => {
  const lines = violations.map(({ kind, root, field }) => {
    if (kind === "unreviewed")
      return `  + ${root}.${field}: exposed but not reviewed (add it to the policy with its authorization rule, or hide it)`;
    if (kind === "stale")
      return `  - ${root}.${field}: in the policy but no longer exposed (remove it)`;
    return `  ! ${root}.${field}: listed without an authorization rule`;
  });
  return `GraphQL surface does not match the reviewed policy:
${lines.join(`
`)}`;
};
var assertSchemaSurface = (schema, policy, options) => {
  const violations = auditSchemaSurface(schema, policy, options);
  if (violations.length)
    throw new Error(formatSchemaSurfaceViolations(violations));
};
var findGeneratedCrudMutations = (schema) => Object.values(rootFields(schema, "Mutation")).filter((field) => {
  const payload = getNamedType2(field.type);
  return payload instanceof GraphQLObjectType && Object.keys(payload.getFields()).some((name) => name.endsWith("Edge"));
}).map((field) => field.name).sort();
var findTableReadFields = (schema) => Object.values(rootFields(schema, "Query")).filter((field) => {
  const name = getNamedType2(field.type).name;
  return name.endsWith("Connection") && field.args.some((arg) => arg.name === "condition") || schema.getType(`${name}Condition`) !== undefined;
}).map((field) => field.name).sort();
export {
  assertNoUnlistedRelationFilters,
  assertSchemaSurface,
  auditRelationFilters,
  auditSchemaSurface,
  findGeneratedCrudMutations,
  findRelationFilters,
  findTableReadFields,
  formatRelationFilterViolations,
  formatSchemaSurfaceViolations,
  listRootFields,
  loadSchema
};
