import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * better-auth is an optional peer. A service that bundles its server (`bun
 * build`) without it installed fails to build if a bundle names it in a
 * literal `import()`, since the bundler tries to resolve it
 */
describe("auth bundles", () => {
  for (const bundle of ["build/auth/index.js", "build/index.js"]) {
    it(`${bundle} does not import better-auth by a literal specifier`, () => {
      const source = readFileSync(
        join(import.meta.dir, "../..", bundle),
        "utf8",
      );

      expect(source).not.toMatch(/import\(\s*["']better-auth/);
    });
  }
});
