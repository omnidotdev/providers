import { describe, expect, it } from "bun:test";

import { envelop, useEngine, useSchema } from "@envelop/core";
import * as GraphQLJS from "graphql";

import { createArmorPlugins } from "../../src/graphql/armor";
import {
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_MAX_TOKENS,
  computeQueryCost,
  createQueryLimitsPlugin,
} from "../../src/graphql/queryLimits";

import type { Plugin } from "@envelop/types";
import type { ExecutionResult } from "graphql";

const { buildSchema, parse } = GraphQLJS;

const schema = buildSchema(/* GraphQL */ `
  type Item {
    id: Int
    name: String
    children(first: Int, last: Int): ItemConnection
  }

  type ItemConnection {
    nodes: [Item]
    totalCount: Int
  }

  type Query {
    items(first: Int, last: Int, after: String): ItemConnection
    item: Item
  }
`);

/** Page size each `items`/`children` call was asked for, in call order */
const pageSizesSeen: Array<{ first?: number | null; last?: number | null }> =
  [];

const page = (args: { first?: number | null; last?: number | null }) => {
  pageSizesSeen.push({ first: args.first, last: args.last });
  const count = Math.min(args.first ?? args.last ?? 1000, 1000);

  return {
    totalCount: count,
    nodes: Array.from({ length: count }, (_, id) => ({
      id,
      name: `item ${id}`,
      children: page,
    })),
  };
};

const rootValue = { items: page, item: () => ({ id: 1, children: page }) };

/** Run a query through Envelop with the given plugins */
const run = async (
  plugins: Plugin[],
  query: string,
  variables?: Record<string, unknown>,
) => {
  pageSizesSeen.length = 0;
  const getEnveloped = envelop({
    plugins: [useEngine(GraphQLJS), useSchema(schema), ...plugins],
  });
  const { execute, contextFactory } = getEnveloped();

  return (await execute({
    schema,
    document: parse(query),
    rootValue,
    contextValue: await contextFactory(),
    variableValues: variables,
  })) as ExecutionResult;
};

/** Run a query through Envelop's parse, validate and execute */
const runValidated = async (plugins: Plugin[], query: string) => {
  pageSizesSeen.length = 0;
  const getEnveloped = envelop({
    plugins: [useEngine(GraphQLJS), useSchema(schema), ...plugins],
  });
  const {
    parse: parseQuery,
    validate,
    execute,
    contextFactory,
    schema: enveloped,
  } = getEnveloped();
  const document = parseQuery(query);
  const errors = validate(enveloped, document);

  if (errors.length) return { errors } as ExecutionResult;

  return (await execute({
    schema: enveloped,
    document,
    rootValue,
    contextValue: await contextFactory(),
  })) as ExecutionResult;
};

/**
 * Fragments `F0`..`F<depth - 1>` on Item, each spreading the next twice (or
 * as `spread` writes it), down to `leaf`: 2^(depth - 1) leaves once expanded
 */
const layeredFragments = (
  depth: number,
  leaf = "id",
  spread = (next: string) => `...${next} ...${next}`,
) =>
  Array.from({ length: depth }, (_, i) =>
    i === depth - 1
      ? `fragment F${i} on Item { ${leaf} }`
      : `fragment F${i} on Item { ${spread(`F${i + 1}`)} }`,
  ).join("\n");

const limits = (maxCost = 1_000_000, extra = {}) => [
  createQueryLimitsPlugin({ maxCost, ...extra }),
];

describe("createQueryLimitsPlugin page sizes", () => {
  it("refuses a literal first over the max page size", async () => {
    const result = await run(limits(), "{ items(first: 500) { totalCount } }");

    expect(result.data).toBeUndefined();
    expect(result.errors?.[0]?.message).toContain(
      `\`first\` on Query.items must be between 0 and ${DEFAULT_MAX_PAGE_SIZE}, got 500`,
    );
    expect(result.errors?.[0]?.extensions?.code).toBe("PAGE_SIZE_LIMIT");
    expect(result.errors?.[0]?.extensions?.http).toEqual({ status: 400 });
    expect(pageSizesSeen).toEqual([]);
  });

  it("refuses a variable first over the max page size", async () => {
    const result = await run(
      limits(),
      "query Q($n: Int) { items(first: $n) { totalCount } }",
      { n: 100_000 },
    );

    expect(result.errors?.[0]?.message).toContain("got 100000");
    expect(pageSizesSeen).toEqual([]);
  });

  it("refuses a nested last over the max page size", async () => {
    const result = await run(
      limits(),
      "{ item { children(last: 101) { totalCount } } }",
    );

    expect(result.errors?.[0]?.message).toContain(
      "`last` on Item.children must be between 0",
    );
  });

  it("refuses a negative page size", async () => {
    const result = await run(limits(), "{ items(first: -1) { totalCount } }");

    expect(result.errors?.[0]?.extensions?.code).toBe("PAGE_SIZE_LIMIT");
  });

  it("refuses a variable default over the max page size", async () => {
    const result = await run(
      limits(),
      "query Q($n: Int = 200) { items(first: $n) { totalCount } }",
    );

    expect(result.errors?.[0]?.message).toContain("got 200");
  });

  it("allows a page size at the max", async () => {
    const result = await run(limits(), "{ items(first: 100) { totalCount } }");

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ items: { totalCount: 100 } });
  });

  it("honors a per-API max page size", async () => {
    const plugins = limits(1_000_000, { maxPageSize: 250 });

    expect(
      (await run(plugins, "{ items(first: 250) { totalCount } }")).errors,
    ).toBeUndefined();
    expect(
      (await run(plugins, "{ items(first: 251) { totalCount } }")).errors,
    ).toHaveLength(1);
  });

  it("applies the default page size when neither first nor last is given", async () => {
    const result = await run(
      limits(),
      "{ items { totalCount nodes { children { totalCount } } } }",
    );

    expect(result.errors).toBeUndefined();
    expect(result.data?.items).toMatchObject({
      totalCount: DEFAULT_MAX_PAGE_SIZE,
    });
    // the nested connection gets the default too
    expect(pageSizesSeen[1]).toEqual({
      first: DEFAULT_MAX_PAGE_SIZE,
      last: undefined,
    });
  });

  it("applies the default page size when first is a null variable", async () => {
    const result = await run(
      limits(1_000_000, { defaultPageSize: 20 }),
      "query Q($n: Int) { items(first: $n) { totalCount } }",
      { n: null },
    );

    expect(result.data).toEqual({ items: { totalCount: 20 } });
  });

  it("keeps a given page size", async () => {
    const result = await run(
      limits(),
      "query Q($n: Int) { items(first: $n) { totalCount } }",
      { n: 7 },
    );

    expect(result.data).toEqual({ items: { totalCount: 7 } });
  });

  it("does not add first when last is given", async () => {
    await run(limits(), "{ items(last: 5) { totalCount } }");

    expect(pageSizesSeen).toEqual([{ first: undefined, last: 5 }]);
  });

  it("applies the default page size inside fragments", async () => {
    const result = await run(
      limits(),
      `
        query Q { ...Items }
        fragment Items on Query { items { totalCount } }
      `,
    );

    expect(result.data).toEqual({
      items: { totalCount: DEFAULT_MAX_PAGE_SIZE },
    });
  });
});

describe("createQueryLimitsPlugin cost", () => {
  // `{ items(first: n) { nodes { id name } } }` costs (2 + 1.5 * (2 + 1.5 * 2)) * n
  const perRow = 2 + 1.5 * (2 + 1.5 * 2);

  it("prices a variable first at the value sent", async () => {
    const query = "query Q($n: Int) { items(first: $n) { nodes { id name } } }";
    const maxCost = perRow * 50;

    expect((await run(limits(maxCost), query, { n: 50 })).errors).toBe(
      undefined,
    );

    const refused = await run(limits(maxCost), query, { n: 51 });

    expect(refused.errors?.[0]?.message).toContain(
      `Query Cost limit of ${maxCost} exceeded`,
    );
    expect(refused.errors?.[0]?.extensions?.code).toBe("QUERY_COST_LIMIT");
    expect(refused.errors?.[0]?.extensions?.http).toEqual({ status: 400 });
    expect(pageSizesSeen).toEqual([]);
  });

  it("prices an omitted first at the default page size", async () => {
    const result = await run(
      limits(perRow * 99),
      "{ items { nodes { id name } } }",
    );

    expect(result.errors?.[0]?.extensions?.code).toBe("QUERY_COST_LIMIT");
  });

  it("prices nested lists by the rows they multiply out to", () => {
    const flat = computeQueryCost(
      parse("{ items(first: 10) { nodes { id } } }"),
      { schema },
    );
    const nested = computeQueryCost(
      parse(
        "{ items(first: 10) { nodes { id children(first: 10) { nodes { id } } } } }",
      ),
      { schema },
    );

    expect(flat).toBe((2 + 1.5 * (2 + 1.5)) * 10);
    const children = (2 + 1.5 * (2 + 1.5)) * 10;

    expect(nested).toBe((2 + 1.5 * (2 + 1.5 * (1 + children))) * 10);
  });

  it("prices fragments like the same selection inlined", () => {
    const inline = computeQueryCost(
      parse("{ items(first: 3) { nodes { id name } } }"),
      { schema },
    );
    const spread = computeQueryCost(
      parse(`
        { items(first: 3) { nodes { ...F } } }
        fragment F on Item { id name }
      `),
      { schema },
    );

    expect(spread).toBe(inline);
  });

  it("prices a connection selecting only its count as one row", () => {
    const countOnly = computeQueryCost(
      parse("{ items { totalCount __typename } }"),
      { schema },
    );
    const nested = computeQueryCost(
      parse("{ items(first: 10) { nodes { children { totalCount } } } }"),
      { schema },
    );

    expect(countOnly).toBe(2 + 1.5 * 2);
    expect(nested).toBe((2 + 1.5 * (2 + 1.5 * (2 + 1.5))) * 10);
  });

  it("prices connections by shape without a schema", () => {
    expect(
      computeQueryCost(parse("{ items { nodes { id } } }"), {
        defaultPageSize: 25,
      }),
    ).toBe((2 + 1.5 * (2 + 1.5)) * 25);
  });

  it("ignores introspection", () => {
    expect(
      computeQueryCost(parse("{ __schema { types { name } } }"), { schema }),
    ).toBe(0);
  });
});

describe("computeQueryCost with fragments spread many times", () => {
  it.each([20, 30, 60])(
    "prices %d layers of repeated spreads in linear time",
    (depth) => {
      const document = parse(`{ item { ...F0 } }\n${layeredFragments(depth)}`);
      const started = performance.now();
      const cost = computeQueryCost(document, { schema });

      expect(performance.now() - started).toBeLessThan(250);
      expect(cost).toBe(2 + 1.5 * 2 ** (depth - 1));
    },
  );

  it("prices a fragment spread twice like it written out twice", () => {
    const spread = computeQueryCost(
      parse(`
        { items(first: 4) { nodes { ...Pair } } }
        fragment Pair on Item { ...Leaf ...Leaf children(first: 2) { nodes { ...Leaf } } }
        fragment Leaf on Item { id name }
      `),
      { schema },
    );
    const inline = computeQueryCost(
      parse(`
        { items(first: 4) { nodes {
          id name id name children(first: 2) { nodes { id name } }
        } } }
      `),
      { schema },
    );

    expect(spread).toBe(inline);
  });

  it("prices fragments inside inline fragments like the same selection inlined", () => {
    const spread = computeQueryCost(
      parse(`
        { item { ... on Item { ...A } ... { ...A children(first: 3) { nodes { ... on Item { ...B } } } } } }
        fragment A on Item { id ... on Item { ...B } }
        fragment B on Item { name }
      `),
      { schema },
    );
    const inline = computeQueryCost(
      parse(`
        { item { id name id name children(first: 3) { nodes { name } } } }
      `),
      { schema },
    );

    expect(spread).toBe(inline);
  });

  it("prices repeated spreads inside inline fragments in linear time", () => {
    const depth = 60;
    const document = parse(
      `{ item { ...F0 } }\n${layeredFragments(
        depth,
        "id",
        (next) => `... on Item { ...${next} } ... { ...${next} }`,
      )}`,
    );
    const started = performance.now();
    const cost = computeQueryCost(document, { schema });

    expect(performance.now() - started).toBeLessThan(250);
    expect(cost).toBe(2 + 1.5 * 2 ** (depth - 1));
  });

  it("reads a fragment's rows once however often it is spread", () => {
    // a connection is priced per row only when some spread selects rows
    const countOnly = computeQueryCost(
      parse(`
        { items { ...Count ...Count } }
        fragment Count on ItemConnection { totalCount }
      `),
      { schema },
    );
    const withRows = computeQueryCost(
      parse(`
        { items(first: 10) { ...Count ...Rows } }
        fragment Count on ItemConnection { totalCount }
        fragment Rows on ItemConnection { nodes { id } }
      `),
      { schema },
    );

    expect(countOnly).toBe(2 + 1.5 * 2);
    expect(withRows).toBe((2 + 1.5 * (1 + 2 + 1.5)) * 10);
  });

  it("prices fragments that spread each other in a cycle as over any limit", () => {
    const started = performance.now();
    const cost = computeQueryCost(
      parse(`
        { item { ...A } }
        fragment A on Item { id ...B }
        fragment B on Item { name ...A ...A }
      `),
      { schema },
    );

    expect(cost).toBe(Number.POSITIVE_INFINITY);
    expect(performance.now() - started).toBeLessThan(250);
  });
});

describe("createQueryLimitsPlugin with fragments spread many times", () => {
  it.each([20, 30, 60])(
    "refuses %d layers of repeated spreads over the cost limit at once",
    async (depth) => {
      const started = performance.now();
      const result = await runValidated(
        createArmorPlugins({ maxCost: 1000 }),
        `{ items(first: 10) { nodes { ...F0 } } }\n${layeredFragments(depth)}`,
      );

      expect(performance.now() - started).toBeLessThan(500);
      expect(result.data).toBeUndefined();
      expect(result.errors?.[0]?.extensions?.code).toBe("QUERY_COST_LIMIT");
      expect(pageSizesSeen).toEqual([]);
    },
  );

  it("runs a fragment spread a few times under the limit", async () => {
    const result = await runValidated(
      createArmorPlugins({ maxCost: 1000 }),
      `{ items(first: 5) { nodes { ...F0 } } }\n${layeredFragments(4, "id name")}`,
    );

    expect(result.errors).toBeUndefined();
    expect(pageSizesSeen).toEqual([{ first: 5, last: undefined }]);
  });

  it("applies the default page size to a field in a fragment spread many times", async () => {
    const result = await run(
      limits(1_000_000, { defaultPageSize: 3 }),
      `
        { item { ...Twice ...Twice } }
        fragment Twice on Item { ...Kids ...Kids }
        fragment Kids on Item { children { totalCount } }
      `,
    );

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ item: { children: { totalCount: 3 } } });
  });

  it("refuses fragments that spread each other in a cycle before pricing", async () => {
    const started = performance.now();
    const result = await run(
      limits(),
      `
        { item { ...A } }
        fragment A on Item { id ...B }
        fragment B on Item { name ...A ...A }
      `,
    );

    expect(performance.now() - started).toBeLessThan(500);
    expect(result.data).toBeUndefined();
    expect(result.errors?.[0]?.extensions?.code).toBe(
      "GRAPHQL_VALIDATION_FAILED",
    );
  });

  it("leaves cycles to validation when it runs first", async () => {
    const result = await runValidated(
      limits(),
      `
        { item { ...A } }
        fragment A on Item { id ...B }
        fragment B on Item { name ...A }
      `,
    );

    expect(result.errors?.[0]?.message).toContain(
      'Cannot spread fragment "A" within itself',
    );
  });
});

describe("createArmorPlugins", () => {
  it("includes the query limits", async () => {
    const result = await run(
      createArmorPlugins({ maxCost: 1_000_000 }),
      "query Q($n: Int) { items(first: $n) { totalCount } }",
      { n: 101 },
    );

    expect(result.errors?.[0]?.extensions?.code).toBe("PAGE_SIZE_LIMIT");
  });
});

describe("createQueryLimitsPlugin token limit", () => {
  /** Parse a query through Envelop with the given plugins */
  const parseWith = (
    plugins: Plugin[],
    query: string,
    options?: { maxTokens?: number },
  ) => {
    const getEnveloped = envelop({
      plugins: [useEngine(GraphQLJS), useSchema(schema), ...plugins],
    });
    const { parse: parseQuery } = getEnveloped();

    try {
      parseQuery(query, options);
      return null;
    } catch (err) {
      return err as Error;
    }
  };

  /** One field repeated until the document has about `tokens` tokens */
  const repeated = (tokens: number) =>
    `{ item { ${Array.from({ length: tokens - 5 }, () => "id").join(" ")} } }`;

  it("refuses a document over the default limit as it is parsed", () => {
    const plugin = createQueryLimitsPlugin({ maxCost: 1000 });

    expect(parseWith([plugin], repeated(DEFAULT_MAX_TOKENS))).toBeNull();
    expect(
      parseWith([plugin], repeated(DEFAULT_MAX_TOKENS + 1))?.message,
    ).toContain(`${DEFAULT_MAX_TOKENS} tokens`);
  });

  it("refuses a large run of one repeated field at once", async () => {
    // Before the limit, validating this cost about 30 s of CPU at 59 KB
    const query = `{ item { ${Array.from({ length: 20_000 }, () => "id").join(" ")} } }`;
    expect(query.length).toBeGreaterThan(59_000);
    const plugin = createQueryLimitsPlugin({ maxCost: 1000 });

    const started = performance.now();
    const result = await runValidated([plugin], query).catch(
      (err: Error) => err,
    );
    const elapsed = performance.now() - started;

    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toContain("tokens");
    expect(elapsed).toBeLessThan(200);
  });

  it("validates the largest document under the limit quickly", async () => {
    const plugin = createQueryLimitsPlugin({ maxCost: 1_000_000 });

    const started = performance.now();
    const result = await runValidated([plugin], repeated(DEFAULT_MAX_TOKENS));

    expect(result.errors).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("takes a lower or higher limit", () => {
    expect(
      parseWith(
        [createQueryLimitsPlugin({ maxCost: 1000, maxTokens: 50 })],
        repeated(51),
      )?.message,
    ).toContain("50 tokens");
    expect(
      parseWith(
        [createQueryLimitsPlugin({ maxCost: 1000, maxTokens: 3000 })],
        repeated(2000),
      ),
    ).toBeNull();
  });

  it("turns off with `maxTokens: false`", () => {
    expect(
      parseWith(
        [createQueryLimitsPlugin({ maxCost: 1000, maxTokens: false })],
        repeated(5000),
      ),
    ).toBeNull();
  });

  it("falls back to the default for a malformed limit", () => {
    for (const maxTokens of [Number.NaN, 0, -5, 2.5]) {
      const plugin = createQueryLimitsPlugin({ maxCost: 1000, maxTokens });

      expect(parseWith([plugin], repeated(DEFAULT_MAX_TOKENS))).toBeNull();
      expect(
        parseWith([plugin], repeated(DEFAULT_MAX_TOKENS + 1)),
      ).toBeInstanceOf(Error);
    }
  });

  it("keeps a lower limit the caller already asks for", () => {
    const plugin = createQueryLimitsPlugin({ maxCost: 1000 });

    expect(
      parseWith([plugin], repeated(20), { maxTokens: 10 })?.message,
    ).toContain("10 tokens");
  });

  it("is applied once under createArmorPlugins, at the configured limit", () => {
    // graphql-armor's own token limit (1000) is off, so a higher limit holds
    // and an over-limit document is refused by this plugin's parse
    const raised = createArmorPlugins({ maxCost: 1000, maxTokens: 3000 });
    expect(parseWith(raised, repeated(2000))).toBeNull();

    const error = parseWith(
      createArmorPlugins({ maxCost: 1000 }),
      repeated(DEFAULT_MAX_TOKENS + 1),
    );
    expect(error?.message).toContain(`${DEFAULT_MAX_TOKENS} tokens`);
    expect(error?.message).not.toContain("Token limit of");
  });
});
