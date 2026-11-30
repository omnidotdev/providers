import { afterEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { syncBrandKit } from "./index";

const base = "https://catalog-assets.fractalusercontent.com/logos/runa/v1";
const logo = (version: string, svg = true) => ({
  version,
  ...(svg ? { svg: `${base}/mark.svg` } : {}),
  png: {
    "64": `${base}/mark-64.png`,
    "128": `${base}/mark-128.png`,
    "256": `${base}/mark-256.png`,
    "512": `${base}/mark-512.png`,
  },
  favicon: `${base}/favicon.ico`,
  appleTouchIcon: `${base}/apple-touch-icon.png`,
  pwa: { "192": `${base}/icon-192.png`, "512": `${base}/icon-512.png` },
});

/** Serve the catalog for `/graphql` and a stub body for every asset URL */
const mockFetch = (productLogo: unknown) => {
  const calls: string[] = [];
  globalThis.fetch = mock(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url.endsWith("/graphql")) {
      return Response.json({
        data: {
          realms: { nodes: [] },
          products: {
            nodes: [
              {
                slug: "runa",
                name: "Runa",
                logo: productLogo,
                brand: { primary: { $type: "color", $value: "#f89d00" } },
                productDeploymentMethods: { nodes: [] },
              },
            ],
          },
          bundles: { nodes: [] },
          productLinks: { nodes: [] },
        },
      });
    }
    return new Response(`bytes:${url.split("/").pop()}`);
  }) as unknown as typeof fetch;
  return calls;
};

const realFetch = globalThis.fetch;
let dir = "";
afterEach(async () => {
  globalThis.fetch = realFetch;
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("syncBrandKit", () => {
  test("writes the fixed kit layout and brand.json", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(logo("v1"));
    const result = await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    expect(result.changed).toBe(true);
    expect((await readdir(dir)).sort()).toEqual([
      "apple-touch-icon.png",
      "brand.json",
      "favicon.ico",
      "icon-192.png",
      "icon-512.png",
      "mark-512.png",
      "mark.svg",
    ]);
    expect(JSON.parse(await readFile(join(dir, "brand.json"), "utf8"))).toEqual(
      {
        productId: "runa",
        name: "Runa",
        version: "v1",
        color: "#f89d00",
      },
    );
  });

  test("skips downloads when the kit version is unchanged", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(logo("v1"));
    await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    const calls = mockFetch(logo("v1"));
    const result = await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    expect(result.changed).toBe(false);
    expect(calls).toEqual(["https://api.test/graphql"]);
  });

  test("wraps the PNG as mark.svg for raster-only logos", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(logo("v2", false));
    await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    const svg = await readFile(join(dir, "mark.svg"), "utf8");
    expect(svg).toContain("data:image/png;base64,");
  });

  test("fails loudly for an unknown product or a product without a logo", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(null);
    await expect(
      syncBrandKit("nope", { outDir: dir, url: "https://api.test/graphql" }),
    ).rejects.toThrow("not in the public catalog");
    await expect(
      syncBrandKit("runa", { outDir: dir, url: "https://api.test/graphql" }),
    ).rejects.toThrow("has no logo yet");
  });
});
