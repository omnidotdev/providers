import { describe, expect, it } from "bun:test";

import { buildSchema, parse, validate } from "graphql";

import { DEFAULT_MAX_COST, createArmorPlugins } from "../../src/graphql/armor";

import type { ValidationRule } from "graphql";

const schema = buildSchema(/* GraphQL */ `
  type Node {
    a: String
    b: String
    c: String
    d: String
    e: String
    f: String
    g: String
    h: String
    child: Node
    children(first: Int): [Node]
  }

  type Query {
    node: Node
  }
`);

/** Validate a query against the armor rules, returning its error messages */
const errorsFor = (query: string, maxCost = 1000) => {
  const rules: ValidationRule[] = [];

  for (const plugin of createArmorPlugins({ maxCost })) {
    plugin.onValidate?.({
      addValidationRule: (rule: ValidationRule) => rules.push(rule),
    } as never);
  }

  try {
    return validate(schema, parse(query), rules).map((e) => e.message);
  } catch (error) {
    // armor rejects by throwing out of the validation visitor
    return [(error as Error).message];
  }
};

describe("createArmorPlugins", () => {
  it("returns an array of plugins", () => {
    const plugins = createArmorPlugins({ maxCost: 5000 });
    expect(Array.isArray(plugins)).toBe(true);
    expect(plugins.length).toBeGreaterThan(0);
  });

  it("accepts full config", () => {
    const plugins = createArmorPlugins({
      maxCost: 10000,
      blockFieldSuggestions: true,
      maxDepth: 15,
      objectCost: 3,
      scalarCost: 2,
      depthCostFactor: 2.0,
      ignoreIntrospection: false,
    });
    expect(Array.isArray(plugins)).toBe(true);
    expect(plugins.length).toBeGreaterThan(0);
  });

  it("uses defaults for optional config", () => {
    // Should not throw with minimal config
    const plugins = createArmorPlugins({ maxCost: 1000 });
    expect(plugins.length).toBeGreaterThan(0);
  });

  it("prices a selection written with fragments like the same selection inlined", () => {
    // scores ~2300 when each spread counts as an extra nesting level (over the
    // 1000 limit), and ~640 flattened
    const query = /* GraphQL */ `
      query Fragments {
        node {
          children(first: 10) {
            ...Outer
          }
        }
      }
      fragment Outer on Node {
        a b c d e f g h
        child {
          ...Inner
        }
      }
      fragment Inner on Node {
        a b c d e f g h
      }
    `;

    expect(errorsFor(query)).toEqual([]);
  });

  it("measures depth through fragments like the same selection inlined", () => {
    // five levels of real nesting; each spread used to add a level, which put
    // this at 11, over the default depth limit of 10
    const query = /* GraphQL */ `
      query Deep {
        node { ...L1 }
      }
      fragment L1 on Node { child { ...L2 } }
      fragment L2 on Node { child { ...L3 } }
      fragment L3 on Node { child { ...L4 } }
      fragment L4 on Node { child { ...L5 } }
      fragment L5 on Node { a }
    `;

    expect(errorsFor(query)).toEqual([]);
  });

  it("still rejects a query whose real cost is over the limit", () => {
    const errors = errorsFor("{ node { children(first: 500) { a b c } } }");

    expect(errors.some((m) => m.includes("Query Cost limit"))).toBe(true);
  });

  it("still rejects a query whose real depth is over the limit", () => {
    const errors = errorsFor(
      "{ node { child { child { child { child { child { child { child { child { child { child { a } } } } } } } } } } } }",
    );

    expect(errors.some((m) => m.includes("Query depth limit"))).toBe(true);
  });

  for (const maxCost of [Number.NaN, Number.POSITIVE_INFINITY, 0, -5]) {
    it(`falls back to the default cost limit for maxCost ${maxCost}`, () => {
      // `+process.env.X!` is NaN when the variable is unset, which used to
      // disable the cost limit entirely
      const overDefault = `{ node { children(first: 500) { ${"a ".repeat(DEFAULT_MAX_COST)} } } }`;

      const errors = errorsFor(overDefault, maxCost);

      expect(
        errors.some((m) =>
          m.includes(`Query Cost limit of ${DEFAULT_MAX_COST}`),
        ),
      ).toBe(true);
      expect(errorsFor("{ node { a } }", maxCost)).toEqual([]);
    });
  }
});
