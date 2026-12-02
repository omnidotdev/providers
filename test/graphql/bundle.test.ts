import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The graphql entry must use the consuming service's own graphql copy. Armor
 * rejects a query by throwing a GraphQLError, and a GraphQL server only shows
 * the client an error that is an instance of its own GraphQLError class, so a
 * copy bundled into this entry turns every limit rejection into a masked 500
 */
describe("graphql entry bundle", () => {
  const bundle = readFileSync(
    join(import.meta.dir, "../../build/graphql/index.js"),
    "utf8",
  );

  it("does not bundle its own copy of graphql", () => {
    expect(bundle).not.toContain("class GraphQLError");
  });

  it("loads graphql from the consumer", () => {
    expect(bundle).toMatch(/__require\("graphql"\)|from "graphql"/);
  });
});
