/**
 * Sitemaps per the sitemap protocol (sitemaps.org): a `<urlset>` of a site's
 * public pages, or a `<sitemapindex>` once they no longer fit in one. The
 * builders are pure so a product unit tests its output without a server, and
 * `createSitemapHandler` turns them into the `/sitemap.xml` route every Omni
 * web app serves
 */
/** Most URLs one sitemap may list, per the sitemap protocol */
export declare const MAX_SITEMAP_URLS = 50000;
/** Highest sitemap page number answered unless a source sets its own */
export declare const MAX_SITEMAP_PAGE = 10000;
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
export type SitemapResult = {
    kind: "xml";
    body: string;
} | {
    kind: "notFound";
} | {
    kind: "unavailable";
};
/** Escape text for an XML element or attribute */
export declare const escapeXml: (value: string) => string;
/** A W3C datetime, or undefined when the value is not a date */
export declare const toLastmod: (value: string | number | Date | null | undefined) => string | undefined;
/**
 * A `<urlset>` sitemap, capped at the protocol's URL limit. Entries whose
 * `loc` is not an absolute http(s) URL are dropped, so a bad row from a feed
 * never invalidates the whole file
 */
export declare const buildUrlset: (urls: SitemapUrl[]) => string;
/** A `<sitemapindex>` pointing at each sitemap page */
export declare const buildSitemapIndex: (locs: string[]) => string;
/** A sitemap page's own URL, as a sitemap index lists it */
export declare const sitemapPageUrl: (origin: string, page: number) => string;
/**
 * The `page` query value: null when absent (the top-level sitemap), a page
 * number, or undefined when it is not one (answer 404)
 */
export declare const parseSitemapPage: (value: string | null, maxPage?: number) => number | null | undefined;
/**
 * The sitemap for a request: a single `<urlset>` while every page fits in
 * one, else a `<sitemapindex>` of the feed's pages at the top level. The
 * site's own paths are listed on the first page
 * @param source - What the site lists, with its origin resolved
 * @param page - The requested page, or null for the top level
 */
export declare const renderSitemap: (source: SitemapSource & {
    origin: string;
}, page: number | null) => Promise<SitemapResult>;
/** A sitemap result as the HTTP response crawlers expect */
export declare const sitemapResponse: (result: SitemapResult) => Response;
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
export declare const createSitemapHandler: (source: SitemapSource) => ((request: Request) => Promise<Response>);
