/**
 * GraphQL query cost, priced the way the API query limits plugin prices it,
 * for tests that keep a client's operations under its API's cost limit. Kept
 * apart from the `graphql` entry so a client can use it without the server
 * packages (Postgraphile, graphile-export) that entry loads
 */
export {
  DEFAULT_MAX_PAGE_SIZE,
  computeQueryCost,
} from "../graphql/queryLimits";

export type { CostOptions } from "../graphql/queryLimits";
