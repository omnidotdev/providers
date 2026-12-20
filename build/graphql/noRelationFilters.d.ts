import type { RelationFilterWhitelist } from "../graphql-surface/relationFilters";
export type NoRelationFiltersPluginConfig = {
    /**
     * Relation filters to keep, keyed `<Type>.<field>` as they appear in the
     * schema (`Post.author`, `User.authoredPosts`), each with the reason it is
     * safe. Keep an edge only when its source and target rows have identical
     * visibility for every caller: a relation filter's subquery skips the
     * `wrapPlans` and scope plugins that guard root connections. Pass the same
     * object to `assertNoUnlistedRelationFilters` in the repo's tests
     */
    whitelist?: RelationFilterWhitelist;
};
/**
 * Create a plugin that turns off filtering by relations
 * (`filter: { author: { ... } }`, `filter: { posts: { some: { ... } } }`,
 * `authorExists`, `postsExist`).
 *
 * A relation filter runs its own subquery against the related table, and that
 * subquery skips the `wrapPlans` and scope plugins that guard root connections.
 * From a row the caller may see, it can test rows the caller may not: hidden
 * children, another workspace's rows, private columns, read out a prefix at a
 * time. The connection filter plugin for Postgraphile v5 ignores its
 * `connectionFilterRelations` option and adds `filterBy` to every relation, so
 * this plugin removes it as an override, after every inferred behavior.
 *
 * Filters on a row's own columns are unaffected. Keep an edge only through
 * `whitelist`, and only when its source and target rows have identical
 * visibility for every caller
 */
export declare const createNoRelationFiltersPlugin: ({ whitelist, }?: NoRelationFiltersPluginConfig) => GraphileConfig.Plugin;
/**
 * Turn off every relation filter. Use `createNoRelationFiltersPlugin` to keep
 * whitelisted edges
 */
export declare const NoRelationFiltersPlugin: GraphileConfig.Plugin;
