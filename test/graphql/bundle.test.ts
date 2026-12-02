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

  it("imports graphql statically from the consumer", () => {
    // a runtime require of graphql is invisible to a service that bundles its
    // server, which then loads a second (CJS) graphql copy next to its bundled
    // one and masks every armor rejection as a 500
    expect(bundle).toContain('from "graphql"');
    expect(bundle).not.toMatch(/require\w*\("graphql/);
  });
});
