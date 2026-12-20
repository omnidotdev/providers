import type { GraphQLSchema } from "graphql";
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
/**
 * List every relation-filter edge the schema exposes: forward and backward
 * single relations (`author: UserFilter`), backward many relations
 * (`authoredPosts: PostToManyPostFilter` with `some`/`every`/`none`), and
 * their `...Exists`/`...Exist` flags.
 */
export declare const findRelationFilters: (schema: GraphQLSchema) => RelationFilterEdge[];
/**
 * Compare the schema's relation filters against the whitelist.
 *
 * Returns every edge that is exposed but not whitelisted, whitelisted but gone
 * (so the whitelist stays an accurate record), or whitelisted without a
 * reason. An empty array means the schema exposes exactly the reviewed edges.
 */
export declare const auditRelationFilters: (schema: GraphQLSchema, whitelist?: RelationFilterWhitelist) => RelationFilterViolation[];
/**
 * Render violations as a readable failure message.
 */
export declare const formatRelationFilterViolations: (violations: RelationFilterViolation[]) => string;
/**
 * Throw unless every relation filter the schema exposes is whitelisted, with
 * a reason, and every whitelisted edge still exists. Call it from a test
 * against the committed `schema.graphql`, so a new foreign key cannot quietly
 * reopen a relation filter.
 */
export declare const assertNoUnlistedRelationFilters: (schema: GraphQLSchema, whitelist?: RelationFilterWhitelist) => void;
