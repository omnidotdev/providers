import { EnvelopArmor } from "@escape.tech/graphql-armor";

type ArmorConfig = {
  maxCost: number;
  blockFieldSuggestions?: boolean;
  maxDepth?: number;
  objectCost?: number;
  scalarCost?: number;
  depthCostFactor?: number;
  ignoreIntrospection?: boolean;
};

/**
 * Create GraphQL Armor security plugins with the given config.
 * Fragments are flattened in both the depth and cost limits, so a selection
 * written with fragments (the codegen norm) is measured like the same
 * selection inlined. Unflattened, every spread counts as an extra nesting
 * level, which inflates cost by `depthCostFactor` per spread and depth by one,
 * and protects nothing since inlining sidesteps it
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
    costLimit: {
      enabled: true,
      maxCost: config.maxCost,
      objectCost: config.objectCost ?? 2,
      scalarCost: config.scalarCost ?? 1,
      depthCostFactor: config.depthCostFactor ?? 1.5,
      flattenFragments: true,
      ignoreIntrospection: config.ignoreIntrospection ?? true,
    },
  });

  return armor.protect().plugins;
};

export type { ArmorConfig };
export { createArmorPlugins };
