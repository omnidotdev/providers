import { EnvelopArmor } from "@escape.tech/graphql-armor";

import { DEFAULT_MAX_COST, createQueryLimitsPlugin } from "./queryLimits";

import type { Plugin } from "@envelop/types";

type ArmorConfig = {
  maxCost: number;
  blockFieldSuggestions?: boolean;
  maxDepth?: number;
  objectCost?: number;
  scalarCost?: number;
  depthCostFactor?: number;
  ignoreIntrospection?: boolean;
  /** Largest `first`/`last` a paginated field accepts (default 100) */
  maxPageSize?: number;
  /** Page size for a paginated field given neither (default `maxPageSize`) */
  defaultPageSize?: number;
  /**
   * Most lexical tokens a document may hold (default 1000), enforced by the
   * query limits plugin; `false` turns it off
   */
  maxTokens?: number | false;
};

/**
 * Create the GraphQL security plugins: graphql-armor's depth limit and field
 * suggestion blocking, plus the query limits plugin (`createQueryLimitsPlugin`)
 * for page sizes and cost. Cost is priced at execution, where variables are
 * known, so a `first` passed as a variable or left out is priced at the rows
 * it reads; graphql-armor's own cost limit counted those as one row.
 * Fragments are flattened in the depth limit, so a selection written with
 * fragments (the codegen norm) is measured like the same selection inlined
 * @param config - Armor configuration
 * @returns Array of Envelop plugins
 * @see https://github.com/escape-technologies/graphql-armor
 */
const createArmorPlugins = (config: ArmorConfig) => {
  const armor = new EnvelopArmor({
    blockFieldSuggestion: {
      enabled: config.blockFieldSuggestions ?? false,
    },
    maxDepth: {
      enabled: true,
      n: config.maxDepth ?? 10,
      flattenFragments: true,
    },
    // priced by the query limits plugin instead, which reads variables
    costLimit: {
      enabled: false,
    },
    // enforced by the query limits plugin instead, so it is applied once
    maxTokens: {
      enabled: false,
    },
  });

  return [
    ...armor.protect().plugins,
    createQueryLimitsPlugin(config),
  ] as Plugin[];
};

export type { ArmorConfig };
export { DEFAULT_MAX_COST, createArmorPlugins };
