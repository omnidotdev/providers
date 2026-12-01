var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/brand-sync/index.ts
var { mkdir, readFile, rm, writeFile } = __require("node:fs/promises");
var { join } = __require("node:path");

// src/catalog/index.ts
var DEFAULT_GRAPHQL_URL = "https://api.omni.dev/graphql";
var PUBLIC_CATALOG_QUERY = `{
  realms(first: 100) { nodes { slug name icon tagline description } }
  products(first: 200) {
    nodes {
      slug name icon description tagline websiteUrl docsUrl repoUrl license brand logo
      selfHostable releaseDate status realm { slug }
      productDeploymentMethods { nodes { deploymentMethod { slug } } }
    }
  }
  bundles(first: 50) {
    nodes {
      slug name description appGrants monthlyPrice yearlyPrice
      monthlyAiCredits
    }
  }
  productLinks(first: 1000) {
    nodes {
      slug sourceProduct { slug } targetProduct { slug } description status
      productLinkRelations { nodes { relationType { slug } } }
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
var fetchPublicCatalog = async (options = {}) => {
  const { url = DEFAULT_GRAPHQL_URL, fetch: fetch2 = globalThis.fetch } = options;
  const res = await fetch2(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: PUBLIC_CATALOG_QUERY })
  });
  if (!res.ok) {
    throw new Error(`omni-api ${url} returned ${res.status}`);
  }
  const payload = await res.json();
  if (payload.errors || !payload.data) {
    throw new Error("omni-api returned no usable catalog");
  }
  return normalizePublicCatalog(payload.data);
};
var DAY_MS = 24 * 60 * 60 * 1000;

// src/brand-sync/index.ts
var download = async (url) => {
  const res = await fetch(url);
  if (!res.ok)
    throw new Error(`brand-sync: ${url} returned ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};
var wrapPng = (png, size = 512) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><image width="${size}" height="${size}" href="data:image/png;base64,${Buffer.from(png).toString("base64")}"/></svg>
`;
var syncBrandKit = async (productId, { outDir = "public/brand", ...fetchOptions } = {}) => {
  const catalog = await fetchPublicCatalog(fetchOptions);
  const product = catalog.products.find((p) => p.id === productId);
  if (!product) {
    throw new Error(`brand-sync: "${productId}" is not in the public catalog (check the id, or make the product public in omni-api)`);
  }
  const logo = product.logo;
  if (!logo) {
    throw new Error(`brand-sync: "${productId}" has no logo yet (add one to omni-api's catalog logos)`);
  }
  const metaPath = join(outDir, "brand.json");
  const previous = await readFile(metaPath, "utf8").then((raw) => JSON.parse(raw)).catch(() => {
    return;
  });
  const files = {
    "mark-512.png": logo.png["512"],
    "favicon.ico": logo.favicon,
    "apple-touch-icon.png": logo.appleTouchIcon,
    "icon-192.png": logo.pwa["192"],
    "icon-512.png": logo.pwa["512"],
    ...logo.svg ? { "mark.svg": logo.svg } : {},
    ...logo.mono ? { "mark-mono.svg": logo.mono } : {},
    ...logo.appIcon ? { "app-icon-1024.png": logo.appIcon } : {},
    ...logo.adaptive ? { "adaptive-foreground-1024.png": logo.adaptive.foreground } : {},
    ...logo.adaptive?.monochrome ? { "adaptive-monochrome-1024.png": logo.adaptive.monochrome } : {}
  };
  const written = [...Object.keys(files), ...logo.svg ? [] : ["mark.svg"]];
  if (previous?.version === logo.version) {
    return {
      version: logo.version,
      changed: false,
      files: [...written, "brand.json"]
    };
  }
  const bytes = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([file, url]) => [file, await download(url)])));
  if (!logo.svg) {
    bytes["mark.svg"] = new TextEncoder().encode(wrapPng(bytes["mark-512.png"]));
  }
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (const [file, data] of Object.entries(bytes)) {
    await writeFile(join(outDir, file), data);
  }
  const meta = {
    productId,
    name: product.name,
    version: logo.version,
    ...product.brand ? { color: product.brand.primary.$value } : {},
    ...logo.adaptive ? { appIconBackground: logo.adaptive.background } : {}
  };
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}
`);
  return {
    version: logo.version,
    changed: true,
    files: [...written, "brand.json"]
  };
};
export {
  syncBrandKit
};
