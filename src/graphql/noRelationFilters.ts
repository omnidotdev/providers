// Load the Postgres behavior, registry and inflection types into the global
// GraphileBuild namespace
import type {} from "postgraphile";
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

type RelationDetails = {
  registry: GraphileBuild.Build["input"]["pgRegistry"];
  codec: GraphileBuild.BehaviorEntities["pgCodecRelation"]["localCodec"];
  relationName: string;
};

/**
 * The schema key (`<Type>.<field>`) of a relation, using the inflectors the
 * connection filter plugin names its relation filter fields with
 */
const relationKey = (
  relation: GraphileBuild.BehaviorEntities["pgCodecRelation"],
  build: GraphileBuild.Build,
): string | null => {
  const registry = build.input.pgRegistry;
  const codec = relation.localCodec;
  const relations = registry.pgRelations[codec.name] ?? {};
  const relationName = Object.keys(relations).find(
    (name) => relations[name] === relation,
  );

  if (!relationName) return null;

  const details: RelationDetails = { registry, codec, relationName };
  const { inflection } = build;
  const field = !relation.isReferencee
    ? inflection.singleRelation(details)
    : relation.isUnique
      ? inflection.singleRelationBackwards(details)
      : inflection._manyRelation(details);

  return `${inflection.tableType(codec)}.${field}`;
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
export const createNoRelationFiltersPlugin = ({
  whitelist = {},
}: NoRelationFiltersPluginConfig = {}): GraphileConfig.Plugin => {
  const keep = new Set(Object.keys(whitelist));

  return {
    name: "NoRelationFiltersPlugin",
    version: "1.0.0",
    schema: {
      entityBehavior: {
        pgCodecRelation: {
          override: {
            provides: ["NoRelationFiltersPlugin"],
            callback: (behavior, relation, build) => {
              if (keep.size) {
                const key = relationKey(relation, build);

                if (key && keep.has(key)) return behavior;
              }

              return [behavior, "-filterBy"];
            },
          },
        },
      },
    },
  };
};

/**
 * Turn off every relation filter. Use `createNoRelationFiltersPlugin` to keep
 * whitelisted edges
 */
export const NoRelationFiltersPlugin: GraphileConfig.Plugin =
  createNoRelationFiltersPlugin();
