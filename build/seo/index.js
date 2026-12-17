// src/seo/jsonLd.ts
var SCRIPT_UNSAFE = {
  "<": "\\u003c",
  ">": "\\u003e",
  "&": "\\u0026",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029"
};
var serializeJsonLd = (data) => JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) => SCRIPT_UNSAFE[char] ?? char);
var jsonLdScript = (data) => ({
  type: "application/ld+json",
  children: serializeJsonLd(data)
});
var OMNI_ORGANIZATION_JSONLD = {
  "@type": "Organization",
  "@id": "https://omni.dev/#organization",
  name: "Omni",
  url: "https://omni.dev"
};
var webSiteId = (url) => `${url.replace(/\/+$/, "")}/#website`;
var describe = (description) => {
  const text = description?.trim();
  return text ? { description: text } : {};
};
var webSiteJsonLd = ({ name, url, description }) => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": webSiteId(url),
  name,
  url,
  ...describe(description),
  publisher: OMNI_ORGANIZATION_JSONLD
});
var softwareApplicationJsonLd = ({
  name,
  url,
  description,
  applicationCategory = "BusinessApplication"
}) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name,
  url,
  ...describe(description),
  applicationCategory,
  operatingSystem: "Web",
  publisher: OMNI_ORGANIZATION_JSONLD
});
// src/seo/lowercaseUrl.ts
var ORIGIN = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i;
var lowercaseSegment = (segment) => segment.replace(/%[\dA-Fa-f]{2}|[A-Z]/g, (match) => match.startsWith("%") ? match : match.toLowerCase());
var lowercaseRedirect = (url, { segments = [0] } = {}) => {
  const origin = url.match(ORIGIN)?.[0] ?? "";
  const rest = url.slice(origin.length);
  const end = rest.search(/[?#]/);
  const path = end === -1 ? rest : rest.slice(0, end);
  const tail = end === -1 ? "" : rest.slice(end);
  const parts = path.split("/");
  let changed = false;
  for (const index of segments) {
    const at = index + 1;
    const part = parts[at];
    if (index < 0 || part === undefined)
      continue;
    const lower = lowercaseSegment(part);
    if (lower !== part) {
      parts[at] = lower;
      changed = true;
    }
  }
  return changed ? `${origin}${parts.join("/")}${tail}` : null;
};
var createLowercaseRedirect = ({
  redirect,
  segments
}) => {
  return ({ location }) => {
    const href = lowercaseRedirect(location.href, { segments });
    if (href)
      throw redirect({ href, statusCode: 301 });
  };
};
// src/seo/robots.ts
var CACHE_ROBOTS = "public, max-age=3600";
var isRootPath = (value) => value.startsWith("/") && !value.startsWith("//");
var assertLine = (value, label) => {
  if (/[\r\n]/.test(value)) {
    throw new TypeError(`robots.txt ${label} must be a single line`);
  }
};
var buildRobotsTxt = ({
  indexable = true,
  disallow = [],
  sitemaps = [],
  comments = [],
  origin
} = {}) => {
  for (const comment of comments)
    assertLine(comment, "comments");
  for (const path of disallow) {
    assertLine(path, "paths");
    if (!path.startsWith("/")) {
      throw new TypeError(`robots.txt path "${path}" must be root-relative ("/dashboard")`);
    }
  }
  for (const sitemap of sitemaps) {
    assertLine(sitemap, "sitemaps");
    if (!/^https?:\/\//i.test(sitemap) && !isRootPath(sitemap)) {
      throw new TypeError(`robots.txt sitemap "${sitemap}" must be an absolute http(s) URL or a root-relative path`);
    }
  }
  const header = comments.map((comment) => `# ${comment}`);
  const rules = indexable ? [
    "User-agent: *",
    "Allow: /",
    ...disallow.map((path) => `Disallow: ${path}`)
  ] : ["User-agent: *", "Disallow: /"];
  const sitemapLines = indexable ? sitemaps.map((sitemap) => `Sitemap: ${origin && isRootPath(sitemap) ? `${origin.replace(/\/+$/, "")}${sitemap}` : sitemap}`) : [];
  return [
    ...header,
    ...header.length ? [""] : [],
    ...rules,
    ...sitemapLines.length ? ["", ...sitemapLines] : [],
    ""
  ].join(`
`);
};
var createRobotsHandler = (options = {}) => {
  const fixed = buildRobotsTxt(options);
  const perRequest = (options.sitemaps ?? []).some(isRootPath);
  return (context) => new Response(perRequest && context?.request ? buildRobotsTxt({
    ...options,
    origin: new URL(context.request.url).origin
  }) : fixed, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE_ROBOTS
    }
  });
};
// src/seo/sitemap.ts
var MAX_SITEMAP_URLS = 50000;
var MAX_SITEMAP_PAGE = 1e4;
var CACHE_SITEMAP = "public, max-age=3600";
var XML_ENTITIES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;"
};
var escapeXml = (value) => value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char] ?? char);
var toLastmod = (value) => {
  if (value === null || value === undefined || value === "")
    return;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};
var isWebUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};
var buildUrlset = (urls) => {
  const entries = urls.filter(({ loc }) => typeof loc === "string" && isWebUrl(loc)).slice(0, MAX_SITEMAP_URLS).map(({ loc, lastmod }) => {
    const time = toLastmod(lastmod);
    const lastmodTag = time ? `<lastmod>${escapeXml(time)}</lastmod>` : "";
    return `<url><loc>${escapeXml(loc)}</loc>${lastmodTag}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    ""
  ].join(`
`);
};
var buildSitemapIndex = (locs) => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...locs.map((loc) => `<sitemap><loc>${escapeXml(loc)}</loc></sitemap>`),
  "</sitemapindex>",
  ""
].join(`
`);
var trimOrigin = (origin) => origin.replace(/\/+$/, "");
var PLACEHOLDER_ORIGIN = "https://origin.invalid";
var sitemapPageUrl = (origin, page) => `${trimOrigin(origin)}/sitemap.xml?page=${page}`;
var parseSitemapPage = (value, maxPage = MAX_SITEMAP_PAGE) => {
  if (value === null)
    return null;
  if (!/^\d{1,6}$/.test(value))
    return;
  const page = Number(value);
  return page >= 1 && page <= maxPage ? page : undefined;
};
var resolvePath = (origin, path) => {
  if (isWebUrl(path))
    return path;
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError(`Sitemap path "${path}" must be root-relative ("/pricing") or an absolute http(s) URL`);
  }
  return path === "/" ? trimOrigin(origin) : `${trimOrigin(origin)}${path}`;
};
var staticUrls = (origin, paths = []) => paths.map((path) => ({ loc: resolvePath(origin, path) }));
var renderSitemap = async (source, page) => {
  const { origin, paths, fetchPage, maxPage = MAX_SITEMAP_PAGE } = source;
  if (!fetchPage) {
    return page === null || page === 1 ? { kind: "xml", body: buildUrlset(staticUrls(origin, paths)) } : { kind: "notFound" };
  }
  let feed;
  try {
    feed = await fetchPage(page ?? 1);
  } catch {
    feed = null;
  }
  if (!feed)
    return { kind: "unavailable" };
  if (page === null && feed.pageCount > 1) {
    const locs = Array.from({ length: Math.min(feed.pageCount, maxPage) }, (_, index) => sitemapPageUrl(origin, index + 1));
    return { kind: "xml", body: buildSitemapIndex(locs) };
  }
  const current = page ?? 1;
  if (current > Math.max(feed.pageCount, 1))
    return { kind: "notFound" };
  return {
    kind: "xml",
    body: buildUrlset([
      ...current === 1 ? staticUrls(origin, paths) : [],
      ...feed.urls
    ])
  };
};
var sitemapResponse = (result) => {
  switch (result.kind) {
    case "xml":
      return new Response(result.body, {
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": CACHE_SITEMAP
        }
      });
    case "notFound":
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" }
      });
    default:
      return new Response("The sitemap is unavailable right now", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "600" }
      });
  }
};
var createSitemapHandler = (source) => {
  staticUrls(source.origin || PLACEHOLDER_ORIGIN, source.paths);
  return async (request) => {
    const url = new URL(request.url);
    const page = parseSitemapPage(url.searchParams.get("page"), source.maxPage);
    if (page === undefined)
      return sitemapResponse({ kind: "notFound" });
    return sitemapResponse(await renderSitemap({ ...source, origin: source.origin || url.origin }, page));
  };
};
export {
  MAX_SITEMAP_PAGE,
  MAX_SITEMAP_URLS,
  OMNI_ORGANIZATION_JSONLD,
  buildRobotsTxt,
  buildSitemapIndex,
  buildUrlset,
  createLowercaseRedirect,
  createRobotsHandler,
  createSitemapHandler,
  escapeXml,
  jsonLdScript,
  lowercaseRedirect,
  parseSitemapPage,
  renderSitemap,
  serializeJsonLd,
  sitemapPageUrl,
  sitemapResponse,
  softwareApplicationJsonLd,
  toLastmod,
  webSiteId,
  webSiteJsonLd
};
