import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "graphql";

import {
  computeQueryCost,
  createQueryLimitsPlugin,
} from "../../src/graphql-cost";

/**
 * Clients import this entry in tests, without the server packages the
 * `graphql` entry needs, so the bundle must load nothing but graphql
 */
describe("graphql-cost entry", () => {
  const bundle = readFileSync(
    join(import.meta.dir, "../../build/graphql-cost/index.js"),
    "utf8",
  );

  it("imports only graphql", () => {
    const imports = [...bundle.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);

    expect(imports).toEqual(["graphql"]);
  });

  it("exports the query limits plugin", () => {
    expect(createQueryLimitsPlugin({ maxCost: 1000 }).onExecute).toBeFunction();
  });

  it("prices an operation", () => {
    expect(computeQueryCost(parse("{ items { nodes { id } } }"))).toBe(
      (2 + 1.5 * (2 + 1.5)) * 100,
    );
  });
});
