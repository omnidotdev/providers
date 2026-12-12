import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (bundle: string) =>
  readFileSync(join(import.meta.dir, "../..", bundle), "utf8");

/**
 * better-auth is an optional peer, loaded lazily by `redactSessionToken`. The
 * auth bundle names it in a literal `import()` so an app's server bundler
 * includes it (an app image that ships only its bundle has no node_modules to
 * resolve a non-literal specifier from at runtime), and no bundle imports it
 * statically, so importing an entry without better-auth installed does not
 * crash. A service that bundles without better-auth installed marks it external
 */
describe("auth bundles", () => {
  it("build/auth/index.js loads better-auth/api by a literal specifier", () => {
    expect(read("build/auth/index.js")).toMatch(
      /import\(\s*["']better-auth\/api["']\s*\)/,
    );
  });

  for (const bundle of ["build/auth/index.js", "build/index.js"]) {
    it(`${bundle} never imports better-auth statically`, () => {
      expect(read(bundle)).not.toMatch(
        /(^|[;\n])\s*import\s[^(]*?from\s*["']better-auth/,
      );
    });
  }
});
