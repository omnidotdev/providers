// src/graphql/queryLimits.ts
import { GraphQLError, Kind, visit } from "graphql";
var DEFAULT_MAX_PAGE_SIZE = 100;
var ROWLESS_CONNECTION_FIELDS = new Set([
  "totalCount",
  "pageInfo",
  "__typename"
]);
var positiveInt = (value, fallback) => value !== undefined && Number.isInteger(value) && value > 0 ? value : fallback;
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
  const { schema } = options;
  const { maxPageSize, defaultPageSize } = resolvePageSizes(options);
  const objectCost = options.objectCost ?? 2;
  const scalarCost = options.scalarCost ?? 1;
  const depthCostFactor = options.depthCostFactor ?? 1.5;
  const ignoreIntrospection = options.ignoreIntrospection ?? true;
  const fragments = fragmentsOf(document);
  const variables = variablesWithDefaults(operation, options.variables);
  const selectionCost = (selectionSet, parentType, inFragments) => {
    let cost = 0;
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        cost += fieldCost(selection, parentType, inFragments);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        cost += selectionCost(selection.selectionSet, narrowType(schema, selection.typeCondition?.name.value, parentType), inFragments);
      } else {
        const name = selection.name.value;
        const fragment = fragments.get(name);
        if (!fragment || inFragments.has(name))
          continue;
        cost += selectionCost(fragment.selectionSet, narrowType(schema, fragment.typeCondition.name.value, parentType), new Set(inFragments).add(name));
      }
    }
    return cost;
  };
  const readsRows = (selectionSet, inFragments) => selectionSet.selections.some((selection) => {
    if (selection.kind === Kind.FIELD)
      return !ROWLESS_CONNECTION_FIELDS.has(selection.name.value);
    if (selection.kind === Kind.INLINE_FRAGMENT)
      return readsRows(selection.selectionSet, inFragments);
    const name = selection.name.value;
    const fragment = fragments.get(name);
    return !!fragment && !inFragments.has(name) && readsRows(fragment.selectionSet, new Set(inFragments).add(name));
  });
  const fieldCost = (field, parentType, inFragments) => {
    const name = field.name.value;
    if (ignoreIntrospection && (name === "__schema" || name === "__type"))
      return 0;
    if (!field.selectionSet)
      return scalarCost;
    const definition = fieldDefinition(parentType, name);
    const childType = definition ? namedType(definition.type) : undefined;
    const rows = isPaginated({ field, parentType, definition }, !!schema) && readsRows(field.selectionSet, inFragments) ? Math.max(pageSizeOf(field, variables, maxPageSize, defaultPageSize), 1) : 1;
    return (objectCost + depthCostFactor * selectionCost(field.selectionSet, childType, inFragments)) * rows;
  };
  return selectionCost(operation.selectionSet, rootType(schema, operation), new Set);
};
export {
  DEFAULT_MAX_PAGE_SIZE,
  computeQueryCost
};
