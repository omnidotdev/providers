import { describe, expect, mock, test } from "bun:test";

import {
  BRAND_TOKENS_EXTENSION,
  NEW_PRODUCT_WINDOW_DAYS,
  PUBLIC_CATALOG_QUERY,
  fetchPublicCatalog,
  normalizePublicCatalog,
  productLifecycleBadge,
  toBrandTokens,
} from "./index";

const sampleData = {
  realms: {
    nodes: [
      { slug: "core", name: "Core", icon: "🧱", tagline: "Foundation" },
      { slug: "empty", name: "Empty", icon: "🫙" },
    ],
  },
  products: {
    nodes: [
      {
        slug: "runa",
        name: "Runa",
        realm: { slug: "core" },
        logo: {
          version: "abc123def456",
          svg: "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/mark.svg",
          png: {
            "64": "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/mark-64.png",
            "128":
              "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/mark-128.png",
            "256":
              "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/mark-256.png",
            "512":
              "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/mark-512.png",
          },
          favicon:
            "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/favicon.ico",
          appleTouchIcon:
            "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/apple-touch-icon.png",
          pwa: {
            "192":
              "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/icon-192.png",
            "512":
              "https://catalog-assets.fractalusercontent.com/logos/runa/abc123def456/icon-512.png",
          },
        },
        releaseDate: "2025-12-21",
        status: "active",
        productDeploymentMethods: {
          nodes: [{ deploymentMethod: { slug: "docker-compose" } }],
        },
      },
      {
        slug: "orin",
        name: "Orin",
        realm: null,
        status: "coming_soon",
        productDeploymentMethods: { nodes: [] },
      },
    ],
  },
  bundles: {
    nodes: [
      {
        slug: "omni-creator",
        name: "Creator",
        appGrants: { runa: "pro" },
        monthlyPrice: 1900,
        yearlyPrice: 18000,
        monthlyAiCredits: 1500,
      },
    ],
  },
  productLinks: {
    nodes: [
      {
        slug: "runa-orin",
        sourceProduct: { slug: "runa" },
        targetProduct: { slug: "orin" },
        status: "planned",
        productLinkRelations: {
          nodes: [{ relationType: { slug: "integrates-with" } }],
        },
      },
    ],
  },
};

describe("normalizePublicCatalog", () => {
  const catalog = normalizePublicCatalog(sampleData);

  test("maps products with realm slug and flattened deployment methods", () => {
    const runa = catalog.products.find((p) => p.id === "runa");
    expect(runa?.realm).toBe("core");
    expect(runa?.deploymentMethods).toEqual(["docker-compose"]);
    const orin = catalog.products.find((p) => p.id === "orin");
    expect(orin?.realm).toBeNull();
    expect(orin?.status).toBe("coming_soon");
  });

  test("carries the logo kit, and leaves it absent for logo-less products", () => {
    expect(PUBLIC_CATALOG_QUERY).toContain("brand logo");
    const runa = catalog.products.find((p) => p.id === "runa");
    expect(runa?.logo?.svg).toMatch(/^https:\/\/.+\/mark\.svg$/);
    expect(runa?.logo?.png["512"]).toMatch(/mark-512\.png$/);
    const orin = catalog.products.find((p) => p.id === "orin");
    expect(orin?.logo).toBeUndefined();
  });

  test("converts a product into a DTCG brand-token file", () => {
    const runa = catalog.products.find((p) => p.id === "runa");
    expect(runa).toBeDefined();
    const tokens = toBrandTokens({
      ...(runa as NonNullable<typeof runa>),
      brand: { primary: { $type: "color", $value: "#f89d00" } },
    });
    expect(tokens?.color.brand.primary).toEqual({
      $type: "color",
      $value: "#f89d00",
    });
    const ext = tokens?.$extensions[BRAND_TOKENS_EXTENSION];
    expect(ext?.productId).toBe("runa");
    expect(ext?.logo?.svg).toMatch(/mark\.svg$/);
    // no brand color means no usable kit
    expect(toBrandTokens(runa as NonNullable<typeof runa>)).toBeUndefined();
  });

  test("drops realms with no product", () => {
    expect(catalog.realms.map((r) => r.slug)).toEqual(["core"]);
  });

  test("carries the bundle AI allowance in whole credits", () => {
    expect(catalog.bundles[0]?.monthlyAiCredits).toBe(1500);
    expect(catalog.bundles[0]).not.toHaveProperty("monthlyCreditAllowance");
  });

  // R2: one unit. The deprecated USD field must not creep back into the query
  test("queries the credit allowance, never the deprecated USD field", () => {
    expect(PUBLIC_CATALOG_QUERY).toContain("monthlyAiCredits");
    expect(PUBLIC_CATALOG_QUERY).not.toContain("monthlyCreditAllowance");
  });

  test("flattens product links into single-pair connections", () => {
    expect(catalog.connections).toHaveLength(1);
    expect(catalog.connections[0]).toMatchObject({
      id: "runa-orin",
      source: "runa",
      target: "orin",
      relations: ["integrates-with"],
    });
  });
});

describe("fetchPublicCatalog", () => {
  const okResponse = (data: unknown) =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ data }),
    }) as Response;

  test("returns the normalized catalog on success", async () => {
    const fetch = mock(async () => okResponse(sampleData));
    const catalog = await fetchPublicCatalog({
      url: "https://example.test/graphql",
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect(catalog.products).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("reads a list longer than a page a page at a time", async () => {
    const [first] = sampleData.productLinks.nodes;
    const second = {
      ...first,
      slug: "orin-runa",
      sourceProduct: { slug: "orin" },
      targetProduct: { slug: "runa" },
    };
    const fetch = mock(async (_url: string, init: RequestInit) => {
      const { query, variables } = JSON.parse(init.body as string) as {
        query: string;
        variables?: { after?: string };
      };

      if (!variables?.after) {
        expect(query).toContain("productLinks(first: 100)");

        return okResponse({
          ...sampleData,
          productLinks: {
            nodes: [first],
            pageInfo: { hasNextPage: true, endCursor: "c1" },
          },
        });
      }

      expect(query).toContain("productLinks(first: 100, after: $after)");
      expect(variables.after).toBe("c1");

      return okResponse({
        productLinks: {
          nodes: [second],
          pageInfo: { hasNextPage: false, endCursor: "c2" },
        },
      });
    });

    const catalog = await fetchPublicCatalog({
      fetch: fetch as unknown as typeof globalThis.fetch,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(catalog.connections.map((c) => c.source)).toEqual(["runa", "orin"]);
  });

  test("asks for no list page over 100 rows", () => {
    for (const [, size] of PUBLIC_CATALOG_QUERY.matchAll(/first: (\d+)/g))
      expect(Number(size)).toBeLessThanOrEqual(100);
  });

  test("throws on a non-ok response", async () => {
    const fetch = mock(async () => ({ ok: false, status: 503 }) as Response);
    expect(
      fetchPublicCatalog({
        fetch: fetch as unknown as typeof globalThis.fetch,
      }),
    ).rejects.toThrow("503");
  });

  test("throws on a GraphQL error payload", async () => {
    const fetch = mock(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ errors: [{ message: "boom" }] }),
        }) as Response,
    );
    expect(
      fetchPublicCatalog({
        fetch: fetch as unknown as typeof globalThis.fetch,
      }),
    ).rejects.toThrow("no usable catalog");
  });
});

describe("productLifecycleBadge", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const daysAgo = (days: number) =>
    new Date(now - days * 86_400_000).toISOString().slice(0, 10);

  test("badges a product released within the window as new", () => {
    expect(
      productLifecycleBadge({ status: "active", releaseDate: daysAgo(3) }, now),
    ).toBe("new");
    expect(
      productLifecycleBadge(
        { status: "active", releaseDate: daysAgo(NEW_PRODUCT_WINDOW_DAYS) },
        now,
      ),
    ).toBe("new");
  });

  test("drops the badge once the window has passed", () => {
    expect(
      productLifecycleBadge(
        { status: "active", releaseDate: daysAgo(NEW_PRODUCT_WINDOW_DAYS + 1) },
        now,
      ),
    ).toBeNull();
  });

  test("coming soon wins over a recent release date", () => {
    expect(
      productLifecycleBadge(
        { status: "coming_soon", releaseDate: daysAgo(1) },
        now,
      ),
    ).toBe("coming_soon");
    expect(productLifecycleBadge({ status: "coming_soon" }, now)).toBe(
      "coming_soon",
    );
  });

  test("no badge without a valid past release date", () => {
    expect(productLifecycleBadge({ status: "active" }, now)).toBeNull();
    expect(
      productLifecycleBadge({ status: "active", releaseDate: "soon" }, now),
    ).toBeNull();
    expect(
      productLifecycleBadge(
        { status: "active", releaseDate: "2027-01-01" },
        now,
      ),
    ).toBeNull();
  });
});
