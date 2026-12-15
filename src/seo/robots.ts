/**
 * `robots.txt` per RFC 9309. Served from a route rather than a static file,
 * so the sitemap URL comes from the app's configured origin (a static file
 * keeps pointing at an old domain after a move) and a site can opt out of
 * search entirely with one flag
 */

/** How long browsers and the edge keep robots.txt */
const CACHE_ROBOTS = "public, max-age=3600";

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
  /** Absolute URLs of the site's sitemaps */
  sitemaps?: string[];
  /** Comment lines for the top of the file, such as the site name and URL */
  comments?: string[];
}

const assertLine = (value: string, label: string): void => {
  if (/[\r\n]/.test(value)) {
    throw new TypeError(`robots.txt ${label} must be a single line`);
  }
};

/**
 * The text of a `robots.txt`
 * @throws TypeError when a value spans lines or a disallowed path is not root-relative
 */
export const buildRobotsTxt = ({
  indexable = true,
  disallow = [],
  sitemaps = [],
  comments = [],
}: RobotsOptions = {}): string => {
  for (const comment of comments) assertLine(comment, "comments");
  for (const path of disallow) {
    assertLine(path, "paths");
    if (!path.startsWith("/")) {
      throw new TypeError(
        `robots.txt path "${path}" must be root-relative ("/dashboard")`,
      );
    }
  }
  for (const sitemap of sitemaps) assertLine(sitemap, "sitemaps");

  const header = comments.map((comment) => `# ${comment}`);
  const rules = indexable
    ? [
        "User-agent: *",
        "Allow: /",
        ...disallow.map((path) => `Disallow: ${path}`),
      ]
    : ["User-agent: *", "Disallow: /"];
  const sitemapLines = indexable
    ? sitemaps.map((sitemap) => `Sitemap: ${sitemap}`)
    : [];

  return [
    ...header,
    ...(header.length ? [""] : []),
    ...rules,
    ...(sitemapLines.length ? ["", ...sitemapLines] : []),
    "",
  ].join("\n");
};

/**
 * The `GET /robots.txt` handler. The file is built once, when the route
 * module loads, so a bad option fails the route's first test
 * @example
 * ```ts
 * const robots = createRobotsHandler({
 *   disallow: ["/dashboard", "/api/"],
 *   sitemaps: [`${app.url}/sitemap.xml`],
 * });
 * export const Route = createFileRoute("/robots.txt")({
 *   server: { handlers: { GET: robots } },
 * });
 * ```
 * @throws TypeError when a value spans lines or a disallowed path is not root-relative
 */
export const createRobotsHandler = (
  options: RobotsOptions = {},
): (() => Response) => {
  const body = buildRobotsTxt(options);

  return () =>
    new Response(body, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": CACHE_ROBOTS,
      },
    });
};
