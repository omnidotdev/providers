/**
 * `robots.txt` per RFC 9309. Served from a route rather than a static file,
 * so the sitemap URL comes from the app's configured origin (a static file
 * keeps pointing at an old domain after a move) and a site can opt out of
 * search entirely with one flag
 */
export interface RobotsOptions {
    /**
     * Whether search engines may crawl the site. False for internal tools and
     * anything not meant to be found: every path is disallowed and no sitemap
     * is named. Defaults to true
     */
    indexable?: boolean;
    /**
     * Root-relative paths crawlers skip, such as the signed-in app, sign-in,
     * and the API (`["/dashboard", "/api/"]`). A trailing slash matches
     * everything under it; without one it also matches any path it prefixes
     */
    disallow?: string[];
    /**
     * The site's sitemaps, as absolute URLs or root-relative paths
     * (`"/sitemap.xml"`). A path is resolved against the origin each request
     * came in on, so robots.txt always names the sitemap on its own host
     */
    sitemaps?: string[];
    /** Comment lines for the top of the file, such as the site name and URL */
    comments?: string[];
}
/**
 * The text of a `robots.txt`. Root-relative sitemaps are written as given;
 * resolve them first with `origin`, as {@link createRobotsHandler} does per
 * request
 * @throws TypeError when a value spans lines or a disallowed path is not root-relative
 */
export declare const buildRobotsTxt: ({ indexable, disallow, sitemaps, comments, origin, }?: RobotsOptions & {
    /** Origin to resolve root-relative sitemaps against */
    origin?: string;
}) => string;
/**
 * The `GET /robots.txt` handler. Options are checked when the route module
 * loads, so a bad one fails the route's first test. Root-relative sitemaps
 * are resolved against each request's origin
 * @example
 * ```ts
 * const robots = createRobotsHandler({
 *   disallow: ["/dashboard", "/api/"],
 *   sitemaps: ["/sitemap.xml"],
 * });
 * export const Route = createFileRoute("/robots.txt")({
 *   server: { handlers: { GET: robots } },
 * });
 * ```
 * @throws TypeError when a value spans lines or a disallowed path is not root-relative
 */
export declare const createRobotsHandler: (options?: RobotsOptions) => ((context?: {
    request?: Request;
}) => Response);
