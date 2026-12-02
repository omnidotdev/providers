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
declare const createArmorPlugins: (config: ArmorConfig) => import("@envelop/types").Plugin<{}>[];
export type { ArmorConfig };
export { createArmorPlugins };
