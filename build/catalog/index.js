// src/catalog/index.ts
var DEFAULT_GRAPHQL_URL = "https://api.omni.dev/graphql";
var CATALOG_SELECTIONS = {
  realms: "slug name icon tagline description",
  products: `slug name icon description tagline websiteUrl docsUrl repoUrl license brand logo
      selfHostable releaseDate status realm { slug }
      productDeploymentMethods(first: 20) { nodes { deploymentMethod { slug } } }`,
  bundles: `slug name description appGrants monthlyPrice yearlyPrice
      monthlyAiCredits`,
  productLinks: `slug sourceProduct { slug } targetProduct { slug } description status
      productLinkRelations(first: 20) { nodes { relationType { slug } } }`
};
var CATALOG_PAGE_SIZE = 100;
var PAGE_INFO = "pageInfo { hasNextPage endCursor }";
var PUBLIC_CATALOG_QUERY = `{
${Object.keys(CATALOG_SELECTIONS).map((list) => `  ${list}(first: ${CATALOG_PAGE_SIZE}) {
    ${PAGE_INFO}
    nodes {
      ${CATALOG_SELECTIONS[list]}
    }
  }`).join(`
`)}
}`;
var catalogPageQuery = (list) => `query CatalogPage($after: Cursor) {
  ${list}(first: ${CATALOG_PAGE_SIZE}, after: $after) {
    ${PAGE_INFO}
    nodes {
      ${CATALOG_SELECTIONS[list]}
    }
  }
}`;
var filterSlugs = (values) => values.filter((s) => Boolean(s));
var normalizePublicCatalog = (data) => {
  const products = data.products.nodes.map((p) => ({
    id: p.slug,
    name: p.name,
    icon: p.icon ?? undefined,
    realm: p.realm?.slug ?? null,
    description: p.description ?? undefined,
    tagline: p.tagline ?? undefined,
    websiteUrl: p.websiteUrl ?? undefined,
    docsUrl: p.docsUrl ?? undefined,
    repoUrl: p.repoUrl ?? undefined,
    license: p.license ?? undefined,
    brand: p.brand ?? undefined,
    logo: p.logo ?? undefined,
    selfHostable: p.selfHostable ?? undefined,
    releaseDate: p.releaseDate ?? undefined,
    status: p.status ?? undefined,
    deploymentMethods: filterSlugs(p.productDeploymentMethods.nodes.map((m) => m.deploymentMethod?.slug))
  }));
  const productRealms = new Set(products.map((p) => p.realm).filter((r) => Boolean(r)));
  const realms = data.realms.nodes.filter((r) => productRealms.has(r.slug)).map((r) => ({
    slug: r.slug,
    name: r.name,
    icon: r.icon ?? undefined,
    tagline: r.tagline ?? undefined,
    description: r.description ?? undefined
  }));
  const bundles = data.bundles.nodes.map((b) => ({
    slug: b.slug,
    name: b.name,
    description: b.description ?? undefined,
    appGrants: b.appGrants,
    monthlyPrice: b.monthlyPrice,
    yearlyPrice: b.yearlyPrice,
    monthlyAiCredits: b.monthlyAiCredits ?? 0
  }));
  const connections = data.productLinks.nodes.filter((l) => l.sourceProduct && l.targetProduct).map((l) => ({
    id: l.slug,
    source: l.sourceProduct.slug,
    target: l.targetProduct.slug,
    relations: filterSlugs(l.productLinkRelations.nodes.map((r) => r.relationType?.slug)).sort(),
    description: l.description ?? undefined,
    status: l.status ?? undefined
  }));
  return { realms, products, bundles, connections };
};
var BRAND_TOKENS_EXTENSION = "dev.omni.brand";
var toBrandTokens = (product) => {
  if (!product.brand)
    return;
  return {
    $description: `${product.name} brand tokens from the Omni catalog`,
    color: { brand: { primary: product.brand.primary } },
    $extensions: {
      [BRAND_TOKENS_EXTENSION]: {
        productId: product.id,
        name: product.name,
        ...product.tagline ? { tagline: product.tagline } : {},
        ...product.websiteUrl ? { websiteUrl: product.websiteUrl } : {},
        ...product.logo ? { logo: product.logo } : {}
      }
    }
  };
};
var fetchPublicCatalog = async (options = {}) => {
  const { url = DEFAULT_GRAPHQL_URL, fetch = globalThis.fetch } = options;
  const request = async (query, variables) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    if (!res.ok) {
      throw new Error(`omni-api ${url} returned ${res.status}`);
    }
    const payload = await res.json();
    if (payload.errors || !payload.data) {
      throw new Error("omni-api returned no usable catalog");
    }
    return payload.data;
  };
  const data = await request(PUBLIC_CATALOG_QUERY);
  for (const list of Object.keys(CATALOG_SELECTIONS)) {
    const connection = data[list];
    let pageInfo = connection.pageInfo;
    while (pageInfo?.hasNextPage && pageInfo.endCursor) {
      const next = (await request(catalogPageQuery(list), {
        after: pageInfo.endCursor
      }))[list];
      connection.nodes.push(...next.nodes);
      pageInfo = next.pageInfo;
    }
  }
  return normalizePublicCatalog(data);
};
var NEW_PRODUCT_WINDOW_DAYS = 30;
var DAY_MS = 24 * 60 * 60 * 1000;
var productLifecycleBadge = (product, now = Date.now()) => {
  if (product.status === "coming_soon")
    return "coming_soon";
  if (!product.releaseDate)
    return null;
  const released = new Date(product.releaseDate).getTime();
  if (Number.isNaN(released) || released > now)
    return null;
  return now - released <= NEW_PRODUCT_WINDOW_DAYS * DAY_MS ? "new" : null;
};
export {
  BRAND_TOKENS_EXTENSION,
  NEW_PRODUCT_WINDOW_DAYS,
  PUBLIC_CATALOG_QUERY,
  fetchPublicCatalog,
  normalizePublicCatalog,
  productLifecycleBadge,
  toBrandTokens
};
