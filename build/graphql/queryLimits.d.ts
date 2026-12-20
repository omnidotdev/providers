import type { Plugin } from "@envelop/types";
import type { DocumentNode, GraphQLSchema } from "graphql";
/**
 * Largest page a paginated list field may return in one request. Fleet UIs
 * show 10 to 50 rows per page, so 100 leaves room for pickers and batch views
 * while keeping one page's database work and response size small. Anything
 * that needs more pages through `after` and `pageInfo.endCursor`. An API can
 * raise or lower it with `maxPageSize`
 */
declare const DEFAULT_MAX_PAGE_SIZE = 100;
/**
 * Cost limit used when `maxCost` is not a positive finite number. Services
 * pass `+process.env.X!`, which is NaN when the variable is unset, and a NaN
 * limit lets every query through, so fall back to this instead
 */
declare const DEFAULT_MAX_COST = 1000;
/**
 * Most lexical tokens a GraphQL document may hold, applied as it is parsed.
 * GraphQL validation runs before any other check and is quadratic in the
 * fields one selection set repeats, so an unbounded document is the cheapest
 * way to stall a server: a 59 KB run of one repeated field cost about 30 s of
 * CPU. The fleet's largest operation (with its fragments) is about 300
 * tokens, and graphql-armor's own token limit defaults to 1000 too
 */
declare const DEFAULT_MAX_TOKENS = 1000;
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
declare const computeQueryCost: (document: DocumentNode, options?: CostOptions) => number | null;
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
declare const createQueryLimitsPlugin: (config: QueryLimitsConfig) => Plugin;
export type { CostOptions, QueryLimitsConfig };
export { DEFAULT_MAX_COST, DEFAULT_MAX_PAGE_SIZE, DEFAULT_MAX_TOKENS, computeQueryCost, createQueryLimitsPlugin, };
