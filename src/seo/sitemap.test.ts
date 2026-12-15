import { describe, expect, it } from "bun:test";

import {
  MAX_SITEMAP_URLS,
  buildSitemapIndex,
  buildUrlset,
  createSitemapHandler,
  escapeXml,
  parseSitemapPage,
  renderSitemap,
  toLastmod,
} from "./sitemap";

import type { SitemapFeedPage } from "./sitemap";

const ORIGIN = "https://blink.omni.dev";

const feed = (
  urls: SitemapFeedPage["urls"],
  pageCount = 1,
): (() => Promise<SitemapFeedPage>) => {
  return async () => ({ urls, pageCount });
};

describe("escapeXml", () => {
  it("escapes the five XML entities", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });
});

describe("toLastmod", () => {
  it("normalizes dates, strings, and epoch milliseconds", () => {
    expect(toLastmod("2026-11-17T07:04:44.682Z")).toBe(
      "2026-11-17T07:04:44.682Z",
    );
    expect(toLastmod(new Date(0))).toBe("1970-01-01T00:00:00.000Z");
    expect(toLastmod(Date.UTC(2026, 0, 1))).toBe("2026-01-01T00:00:00.000Z");
  });

  it("drops values that are not dates", () => {
    expect(toLastmod("not a date")).toBeUndefined();
    expect(toLastmod("")).toBeUndefined();
    expect(toLastmod(null)).toBeUndefined();
    expect(toLastmod(undefined)).toBeUndefined();
  });
});

describe("buildUrlset", () => {
  it("lists each URL with its escaped location and last change", () => {
    const xml = buildUrlset([
      { loc: `${ORIGIN}/@a?x=1&y=2`, lastmod: "2026-01-01T00:00:00Z" },
      { loc: `${ORIGIN}/pricing` },
    ]);

    expect(xml).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    );
    expect(xml).toContain(
      `<url><loc>${ORIGIN}/@a?x=1&amp;y=2</loc><lastmod>2026-01-01T00:00:00.000Z</lastmod></url>`,
    );
    expect(xml).toContain(`<url><loc>${ORIGIN}/pricing</loc></url>`);
  });

  it("drops entries that are not absolute web URLs", () => {
    const xml = buildUrlset([
      { loc: "/relative" },
      { loc: "javascript:alert(1)" },
      { loc: `${ORIGIN}/ok` },
    ]);

    expect(xml.match(/<url>/g)).toHaveLength(1);
  });

  it("caps a sitemap at the protocol limit", () => {
    const urls = Array.from({ length: MAX_SITEMAP_URLS + 5 }, (_, i) => ({
      loc: `${ORIGIN}/p${i}`,
    }));

    expect(buildUrlset(urls).match(/<url>/g)).toHaveLength(MAX_SITEMAP_URLS);
  });
});

describe("buildSitemapIndex", () => {
  it("points at each sitemap page", () => {
    const xml = buildSitemapIndex([`${ORIGIN}/sitemap.xml?page=1`]);

    expect(xml).toContain("<sitemapindex");
    expect(xml).toContain(
      `<sitemap><loc>${ORIGIN}/sitemap.xml?page=1</loc></sitemap>`,
    );
  });
});

describe("parseSitemapPage", () => {
  it("reads the top level, a page, and anything else", () => {
    expect(parseSitemapPage(null)).toBeNull();
    expect(parseSitemapPage("3")).toBe(3);
    expect(parseSitemapPage("0")).toBeUndefined();
    expect(parseSitemapPage("-1")).toBeUndefined();
    expect(parseSitemapPage("1e3")).toBeUndefined();
    expect(parseSitemapPage("abc")).toBeUndefined();
    expect(parseSitemapPage("10001")).toBeUndefined();
    expect(parseSitemapPage("5", 4)).toBeUndefined();
  });
});

describe("renderSitemap", () => {
  it("lists a static site's paths, the root as the bare origin", async () => {
    const result = await renderSitemap(
      { origin: `${ORIGIN}/`, paths: ["/", "/pricing"] },
      null,
    );

    expect(result.kind).toBe("xml");
    if (result.kind !== "xml") return;
    expect(result.body).toContain(`<loc>${ORIGIN}</loc>`);
    expect(result.body).toContain(`<loc>${ORIGIN}/pricing</loc>`);
  });

  it("answers 404 past the only page of a static site", async () => {
    expect(await renderSitemap({ origin: ORIGIN, paths: ["/"] }, 2)).toEqual({
      kind: "notFound",
    });
  });

  it("lists static paths and the first feed page together", async () => {
    const result = await renderSitemap(
      {
        origin: ORIGIN,
        paths: ["/"],
        fetchPage: feed([{ loc: `${ORIGIN}/@aurora`, lastmod: "2026-12-01" }]),
      },
      null,
    );

    if (result.kind !== "xml") throw new Error(result.kind);
    expect(result.body).toContain(`<loc>${ORIGIN}</loc>`);
    expect(result.body).toContain(`<loc>${ORIGIN}/@aurora</loc>`);
  });

  it("serves an index once the feed spans pages", async () => {
    const result = await renderSitemap(
      { origin: ORIGIN, paths: ["/"], fetchPage: feed([], 3) },
      null,
    );

    if (result.kind !== "xml") throw new Error(result.kind);
    expect(result.body).toContain("<sitemapindex");
    expect(result.body).toContain(`${ORIGIN}/sitemap.xml?page=3`);
  });

  it("lists static paths on the first page only", async () => {
    const source = {
      origin: ORIGIN,
      paths: ["/pricing"],
      fetchPage: feed([{ loc: `${ORIGIN}/@b` }], 2),
    };

    const first = await renderSitemap(source, 1);
    const second = await renderSitemap(source, 2);
    if (first.kind !== "xml" || second.kind !== "xml") throw new Error();
    expect(first.body).toContain("/pricing");
    expect(second.body).not.toContain("/pricing");
  });

  it("answers 404 past the last feed page", async () => {
    expect(
      await renderSitemap({ origin: ORIGIN, fetchPage: feed([], 2) }, 3),
    ).toEqual({ kind: "notFound" });
  });

  it("serves the static paths when the feed is empty", async () => {
    const result = await renderSitemap(
      { origin: ORIGIN, paths: ["/"], fetchPage: feed([], 0) },
      null,
    );

    expect(result.kind).toBe("xml");
  });

  it("is unavailable when the feed is down or throws", async () => {
    expect(
      await renderSitemap(
        { origin: ORIGIN, fetchPage: async () => null },
        null,
      ),
    ).toEqual({ kind: "unavailable" });
    expect(
      await renderSitemap(
        {
          origin: ORIGIN,
          fetchPage: async () => {
            throw new Error("down");
          },
        },
        null,
      ),
    ).toEqual({ kind: "unavailable" });
  });
});

describe("createSitemapHandler", () => {
  it("rejects a path that is neither root-relative nor absolute", () => {
    expect(() =>
      createSitemapHandler({ origin: ORIGIN, paths: ["pricing"] }),
    ).toThrow(TypeError);
    expect(() =>
      createSitemapHandler({ origin: ORIGIN, paths: ["//evil.example"] }),
    ).toThrow(TypeError);
  });

  it("serves XML with a cache header", async () => {
    const handler = createSitemapHandler({ origin: ORIGIN, paths: ["/"] });
    const response = await handler(new Request(`${ORIGIN}/sitemap.xml`));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/xml; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("answers 404 for a page that is not a number", async () => {
    const handler = createSitemapHandler({ origin: ORIGIN, paths: ["/"] });
    const response = await handler(
      new Request(`${ORIGIN}/sitemap.xml?page=abc`),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("builds URLs from the request's origin when none is configured", async () => {
    const handler = createSitemapHandler({
      origin: undefined,
      paths: ["/", "/pricing"],
    });
    const body = await (
      await handler(new Request("https://cli.omni.dev/sitemap.xml"))
    ).text();

    expect(body).toContain("<loc>https://cli.omni.dev</loc>");
    expect(body).toContain("<loc>https://cli.omni.dev/pricing</loc>");
  });

  it("prefers the configured origin over the request's", async () => {
    const handler = createSitemapHandler({ origin: ORIGIN, paths: ["/"] });
    const body = await (
      await handler(new Request("http://10.0.0.5:3000/sitemap.xml"))
    ).text();

    expect(body).toContain(`<loc>${ORIGIN}</loc>`);
  });

  it("answers 503 with a retry hint when the feed is down", async () => {
    const handler = createSitemapHandler({
      origin: ORIGIN,
      fetchPage: async () => null,
    });
    const response = await handler(new Request(`${ORIGIN}/sitemap.xml`));

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("600");
  });
});
