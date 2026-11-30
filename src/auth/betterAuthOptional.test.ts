import { describe, expect, it } from "bun:test";
import { Glob } from "bun";

/**
 * better-auth is an optional peer, so no module outside a test may import it
 * statically: a service without better-auth that imports
 * `@omnidotdev/providers/auth` (or any other entry) would crash at load.
 * Type-only imports are erased and fine; load it with `import()` where needed
 */
describe("better-auth stays an optional peer", () => {
  it("is never imported statically by package source", async () => {
    const offenders: string[] = [];
    for await (const file of new Glob("src/**/*.{ts,tsx}").scan(".")) {
      if (/\.test\.tsx?$/.test(file)) continue;
      const source = await Bun.file(file).text();
      const staticImport =
        /^\s*(import|export)\s+(?!type\b)[^;]*?from\s+["']better-auth(\/[^"']*)?["']/m;
      if (staticImport.test(source)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
