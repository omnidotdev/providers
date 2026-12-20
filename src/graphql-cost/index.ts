/**
 * GraphQL token, page size and cost limits with no dependency but graphql: the
 * query limits plugin, and `computeQueryCost` for tests that keep a client's
 * operations under its API's cost limit. Kept apart from the `graphql` entry
 * so a client, or a server on an older Postgraphile, can use them without the
 * server packages (Postgraphile utils, graphile-export) that entry loads
 */
export {
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_MAX_TOKENS,
  computeQueryCost,
  createQueryLimitsPlugin,
} from "../graphql/queryLimits";

export type { CostOptions, QueryLimitsConfig } from "../graphql/queryLimits";
