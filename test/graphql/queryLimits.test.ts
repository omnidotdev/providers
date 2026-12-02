import { describe, expect, it } from "bun:test";

import { envelop, useEngine, useSchema } from "@envelop/core";
import * as GraphQLJS from "graphql";

import { createArmorPlugins } from "../../src/graphql/armor";
import {
  DEFAULT_MAX_PAGE_SIZE,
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
