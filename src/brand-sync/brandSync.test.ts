import { afterEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { syncBrandKit } from "./index";

const base = "https://catalog-assets.fractalusercontent.com/logos/runa/v1";
const logo = (
  version: string,
  svg = true,
  appIcons: "none" | "full" | "no-mono" = "none",
) => ({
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
  ...(appIcons === "none"
    ? {}
    : {
        appIcon: `${base}/app-icon-1024.png`,
        adaptive: {
          foreground: `${base}/adaptive-foreground-1024.png`,
          ...(appIcons === "full"
            ? { monochrome: `${base}/adaptive-monochrome-1024.png` }
            : {}),
          background: "#0a0a0a",
        },
      }),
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

  test("writes the app icon files when the kit has them", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(logo("v3", true, "full"));
    const result = await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    const expected = [
      "adaptive-foreground-1024.png",
      "adaptive-monochrome-1024.png",
      "app-icon-1024.png",
      "apple-touch-icon.png",
      "brand.json",
      "favicon.ico",
      "icon-192.png",
      "icon-512.png",
      "mark-512.png",
      "mark.svg",
    ];
    expect((await readdir(dir)).sort()).toEqual(expected);
    expect([...result.files].sort()).toEqual(expected);
    expect(await readFile(join(dir, "app-icon-1024.png"), "utf8")).toBe(
      "bytes:app-icon-1024.png",
    );
    expect(JSON.parse(await readFile(join(dir, "brand.json"), "utf8"))).toEqual(
      {
        productId: "runa",
        name: "Runa",
        version: "v3",
        color: "#f89d00",
        appIconBackground: "#0a0a0a",
      },
    );
  });

  test("skips the monochrome layer when the kit has none", async () => {
    dir = await mkdtemp(join(tmpdir(), "brand-"));
    mockFetch(logo("v4", true, "no-mono"));
    await syncBrandKit("runa", {
      outDir: dir,
      url: "https://api.test/graphql",
    });
    const files = await readdir(dir);
    expect(files).toContain("app-icon-1024.png");
    expect(files).toContain("adaptive-foreground-1024.png");
    expect(files).not.toContain("adaptive-monochrome-1024.png");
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
