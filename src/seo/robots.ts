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
  /**
   * The site's sitemaps, as absolute URLs or root-relative paths
   * (`"/sitemap.xml"`). A path is resolved against the origin each request
   * came in on, so robots.txt always names the sitemap on its own host
   */
  sitemaps?: string[];
  /** Comment lines for the top of the file, such as the site name and URL */
  comments?: string[];
}

const isRootPath = (value: string): boolean =>
  value.startsWith("/") && !value.startsWith("//");

const assertLine = (value: string, label: string): void => {
  if (/[\r\n]/.test(value)) {
    throw new TypeError(`robots.txt ${label} must be a single line`);
  }
};

/**
 * The text of a `robots.txt`. Root-relative sitemaps are written as given;
 * resolve them first with `origin`, as {@link createRobotsHandler} does per
 * request
 * @throws TypeError when a value spans lines or a disallowed path is not root-relative
 */
export const buildRobotsTxt = ({
  indexable = true,
  disallow = [],
  sitemaps = [],
  comments = [],
  origin,
}: RobotsOptions & {
  /** Origin to resolve root-relative sitemaps against */
  origin?: string;
} = {}): string => {
  for (const comment of comments) assertLine(comment, "comments");
  for (const path of disallow) {
    assertLine(path, "paths");
    if (!path.startsWith("/")) {
      throw new TypeError(
        `robots.txt path "${path}" must be root-relative ("/dashboard")`,
      );
    }
  }
  for (const sitemap of sitemaps) {
    assertLine(sitemap, "sitemaps");
    if (!/^https?:\/\//i.test(sitemap) && !isRootPath(sitemap)) {
      throw new TypeError(
        `robots.txt sitemap "${sitemap}" must be an absolute http(s) URL or a root-relative path`,
      );
    }
  }

  const header = comments.map((comment) => `# ${comment}`);
  const rules = indexable
    ? [
        "User-agent: *",
        "Allow: /",
        ...disallow.map((path) => `Disallow: ${path}`),
      ]
    : ["User-agent: *", "Disallow: /"];
  const sitemapLines = indexable
    ? sitemaps.map(
        (sitemap) =>
          `Sitemap: ${origin && isRootPath(sitemap) ? `${origin.replace(/\/+$/, "")}${sitemap}` : sitemap}`,
      )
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
export const createRobotsHandler = (
  options: RobotsOptions = {},
): ((context?: { request?: Request }) => Response) => {
  const fixed = buildRobotsTxt(options);
  const perRequest = (options.sitemaps ?? []).some(isRootPath);

  return (context) =>
    new Response(
      perRequest && context?.request
        ? buildRobotsTxt({
            ...options,
            origin: new URL(context.request.url).origin,
          })
        : fixed,
      {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": CACHE_ROBOTS,
        },
      },
    );
};
