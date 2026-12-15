/**
 * Sitemaps per the sitemap protocol (sitemaps.org): a `<urlset>` of a site's
 * public pages, or a `<sitemapindex>` once they no longer fit in one. The
 * builders are pure so a product unit tests its output without a server, and
 * `createSitemapHandler` turns them into the `/sitemap.xml` route every Omni
 * web app serves
 */

/** Most URLs one sitemap may list, per the sitemap protocol */
export const MAX_SITEMAP_URLS = 50_000;

/** Highest sitemap page number answered unless a source sets its own */
export const MAX_SITEMAP_PAGE = 10_000;

/** How long browsers and the edge keep a sitemap, so crawlers rarely reach the origin */
const CACHE_SITEMAP = "public, max-age=3600";

/** A page as a sitemap lists it */
export interface SitemapUrl {
  /** Absolute http(s) URL of the page, as its canonical link declares it */
  loc: string;
  /** When the page last changed; dropped when it is not a valid date */
  lastmod?: string | number | Date | null;
}

/** One page of a product's dynamic pages (profiles, posts, listings) */
export interface SitemapFeedPage {
  urls: SitemapUrl[];
  /** How many feed pages exist in all (0 or 1 when everything fits in one) */
  pageCount: number;
}

/** What a sitemap lists */
export interface SitemapSource {
  /**
   * The site's canonical origin, e.g. `https://blink.omni.dev`. When it is
   * unset (an app whose base URL comes from an env that is missing), the
   * handler uses the origin the request came in on
   */
  origin?: string;
  /**
   * The site's own public pages (landing, pricing, demo), as root-relative
   * paths or absolute URLs. Listed on the first sitemap page, without a
   * `lastmod`, since static pages carry no reliable change time
   */
  paths?: string[];
  /**
   * Dynamic pages a page at a time (1-based). Return null, or throw, when the
   * source is unavailable: the sitemap answers 503 so crawlers retry later
   * instead of reading every page as gone. Keep a feed page at or under
   * {@link MAX_SITEMAP_URLS} minus `paths`, since the first page lists both
   */
  fetchPage?: (page: number) => Promise<SitemapFeedPage | null>;
  /** Highest page number answered; defaults to {@link MAX_SITEMAP_PAGE} */
  maxPage?: number;
}

/** A rendered sitemap request */
export type SitemapResult =
  | { kind: "xml"; body: string }
  | { kind: "notFound" }
  | { kind: "unavailable" };

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/** Escape text for an XML element or attribute */
export const escapeXml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char] ?? char);

/** A W3C datetime, or undefined when the value is not a date */
export const toLastmod = (
  value: string | number | Date | null | undefined,
): string | undefined => {
  if (value === null || value === undefined || value === "") return undefined;

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

const isWebUrl = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);

    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

/**
 * A `<urlset>` sitemap, capped at the protocol's URL limit. Entries whose
 * `loc` is not an absolute http(s) URL are dropped, so a bad row from a feed
 * never invalidates the whole file
 */
export const buildUrlset = (urls: SitemapUrl[]): string => {
  const entries = urls
    .filter(({ loc }) => typeof loc === "string" && isWebUrl(loc))
    .slice(0, MAX_SITEMAP_URLS)
    .map(({ loc, lastmod }) => {
      const time = toLastmod(lastmod);
      const lastmodTag = time ? `<lastmod>${escapeXml(time)}</lastmod>` : "";

      return `<url><loc>${escapeXml(loc)}</loc>${lastmodTag}</url>`;
    });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
};

/** A `<sitemapindex>` pointing at each sitemap page */
export const buildSitemapIndex = (locs: string[]): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...locs.map((loc) => `<sitemap><loc>${escapeXml(loc)}</loc></sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");

const trimOrigin = (origin: string): string => origin.replace(/\/+$/, "");

/** Stands in for an origin known only per request, to check paths up front */
const PLACEHOLDER_ORIGIN = "https://origin.invalid";

/** A sitemap page's own URL, as a sitemap index lists it */
export const sitemapPageUrl = (origin: string, page: number): string =>
  `${trimOrigin(origin)}/sitemap.xml?page=${page}`;

/**
 * The `page` query value: null when absent (the top-level sitemap), a page
 * number, or undefined when it is not one (answer 404)
 */
export const parseSitemapPage = (
  value: string | null,
  maxPage = MAX_SITEMAP_PAGE,
): number | null | undefined => {
  if (value === null) return null;
  if (!/^\d{1,6}$/.test(value)) return undefined;

  const page = Number(value);

  return page >= 1 && page <= maxPage ? page : undefined;
};

/**
 * A static path or URL as an absolute URL on the site. The root path is the
 * bare origin, matching how products declare their canonical home URL
 * @throws TypeError for anything that is neither a root-relative path nor an absolute http(s) URL
 */
const resolvePath = (origin: string, path: string): string => {
  if (isWebUrl(path)) return path;
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError(
      `Sitemap path "${path}" must be root-relative ("/pricing") or an absolute http(s) URL`,
    );
  }

  return path === "/" ? trimOrigin(origin) : `${trimOrigin(origin)}${path}`;
};

const staticUrls = (origin: string, paths: string[] = []): SitemapUrl[] =>
  paths.map((path) => ({ loc: resolvePath(origin, path) }));

/**
 * The sitemap for a request: a single `<urlset>` while every page fits in
 * one, else a `<sitemapindex>` of the feed's pages at the top level. The
 * site's own paths are listed on the first page
 * @param source - What the site lists, with its origin resolved
 * @param page - The requested page, or null for the top level
 */
export const renderSitemap = async (
  source: SitemapSource & { origin: string },
  page: number | null,
): Promise<SitemapResult> => {
  const { origin, paths, fetchPage, maxPage = MAX_SITEMAP_PAGE } = source;

  if (!fetchPage) {
    return page === null || page === 1
      ? { kind: "xml", body: buildUrlset(staticUrls(origin, paths)) }
      : { kind: "notFound" };
  }

  let feed: SitemapFeedPage | null;
  try {
    feed = await fetchPage(page ?? 1);
  } catch {
    feed = null;
  }
  if (!feed) return { kind: "unavailable" };

  if (page === null && feed.pageCount > 1) {
    const locs = Array.from(
      { length: Math.min(feed.pageCount, maxPage) },
      (_, index) => sitemapPageUrl(origin, index + 1),
    );

    return { kind: "xml", body: buildSitemapIndex(locs) };
  }

  const current = page ?? 1;
  if (current > Math.max(feed.pageCount, 1)) return { kind: "notFound" };

  return {
    kind: "xml",
    body: buildUrlset([
      ...(current === 1 ? staticUrls(origin, paths) : []),
      ...feed.urls,
    ]),
  };
};

/** A sitemap result as the HTTP response crawlers expect */
export const sitemapResponse = (result: SitemapResult): Response => {
  switch (result.kind) {
    case "xml":
      return new Response(result.body, {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": CACHE_SITEMAP,
        },
      });
    case "notFound":
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    default:
      // Crawlers retry a 503 later, rather than reading a sitemap missing
      // every page as the pages being gone
      return new Response("The sitemap is unavailable right now", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "600" },
      });
  }
};

/**
 * The `GET /sitemap.xml` handler: the top-level sitemap, or one page of it
 * at `/sitemap.xml?page=<n>`. Static paths are checked here, so a typo fails
 * the route's first test rather than a crawl. Without an `origin`, URLs are
 * built from the origin the request came in on
 * @example
 * ```ts
 * const sitemap = createSitemapHandler({ origin: app.url, paths: ["/", "/pricing"] });
 * export const Route = createFileRoute("/sitemap.xml")({
 *   server: { handlers: { GET: ({ request }) => sitemap(request) } },
 * });
 * ```
 * @throws TypeError when a static path is neither root-relative nor an absolute http(s) URL
 */
export const createSitemapHandler = (
  source: SitemapSource,
): ((request: Request) => Promise<Response>) => {
  staticUrls(source.origin || PLACEHOLDER_ORIGIN, source.paths);

  return async (request) => {
    const url = new URL(request.url);
    const page = parseSitemapPage(url.searchParams.get("page"), source.maxPage);
    if (page === undefined) return sitemapResponse({ kind: "notFound" });

    return sitemapResponse(
      await renderSitemap(
        { ...source, origin: source.origin || url.origin },
        page,
      ),
    );
  };
};
