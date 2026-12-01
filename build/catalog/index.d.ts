/**
 * Public product catalog client.
 *
 * omni-api owns the catalog (DB-synced, filtered to public entities on its
 * public GraphQL surface). This fetches that surface and normalizes it into
 * flat arrays every catalog-driven surface (the marketing site, the Omniverse
 * visualizer, the CLI registry) can render, so each stops hand-rolling the
 * query, types, and GraphQL-to-flat mapping.
 *
 * The API already filters `products`, `productLinks`, and `bundles` to public
 * entities, so no filtering happens here beyond dropping realms that carry no
 * product. Callers own their own fallback (e.g. a committed snapshot) since
 * this throws on a failed fetch.
 */
/** The public catalog surface. `products` is `is_public`-filtered server-side. */
export declare const PUBLIC_CATALOG_QUERY = "{\n  realms(first: 100) { nodes { slug name icon tagline description } }\n  products(first: 200) {\n    nodes {\n      slug name icon description tagline websiteUrl docsUrl repoUrl license brand logo\n      selfHostable releaseDate status realm { slug }\n      productDeploymentMethods { nodes { deploymentMethod { slug } } }\n    }\n  }\n  bundles(first: 50) {\n    nodes {\n      slug name description appGrants monthlyPrice yearlyPrice\n      monthlyAiCredits\n    }\n  }\n  productLinks(first: 1000) {\n    nodes {\n      slug sourceProduct { slug } targetProduct { slug } description status\n      productLinkRelations { nodes { relationType { slug } } }\n    }\n  }\n}";
export interface PublicRealm {
    slug: string;
    name: string;
    icon?: string;
    tagline?: string;
    description?: string;
}
/**
 * A single W3C Design Tokens (DTCG) color token. `$value` is a hex sRGB
 * string (e.g. "#22C55E").
 *
 * @see https://tr.designtokens.org/format
 */
export interface ColorToken {
    $type: "color";
    $value: string;
    $description?: string;
}
/**
 * A product's brand token group, shaped per the DTCG format. `primary` is the
 * canonical brand color; consumers derive any tints/shades themselves.
 */
export interface ProductBrand {
    primary: ColorToken;
}
/**
 * A product's generated logo kit. Every value is an absolute, content-hashed
 * URL (a changed logo gets new URLs), so the files are safe to cache forever.
 */
export interface ProductLogo {
    /** Content hash of the logo master; changes whenever the logo changes. */
    version: string;
    /** Vector mark in the brand color (absent when the master is raster). */
    svg?: string;
    /** Single-color vector mark, when one exists. */
    mono?: string;
    /** Transparent PNG renders of the mark, keyed by pixel size. */
    png: Record<"64" | "128" | "256" | "512", string>;
    /** Multi-size favicon (16, 32, 48). */
    favicon: string;
    /** 180px icon on a white tile for iOS home screens. */
    appleTouchIcon: string;
    /** PWA manifest icons, keyed by pixel size. */
    pwa: Record<"192" | "512", string>;
    /**
     * 1024px fully opaque native app icon (no alpha channel, as iOS requires):
     * the mark centered on a solid tile, `adaptive.background`. Use it as the
     * source for desktop (Tauri) and mobile (Expo) app icons.
     */
    appIcon?: string;
    /** Android adaptive icon layers, 1024px each. */
    adaptive?: {
        /** Transparent layer with the mark inside the adaptive safe zone. */
        foreground: string;
        /** Same geometry from the single-color mark, when one exists. */
        monochrome?: string;
        /** Solid background color (hex), the same tile as `appIcon`. */
        background: string;
    };
}
export interface PublicProduct {
    id: string;
    name: string;
    icon?: string;
    realm: string | null;
    description?: string;
    tagline?: string;
    websiteUrl?: string;
    docsUrl?: string;
    /** Canonical public source repository, for open-source products. */
    repoUrl?: string;
    license?: string;
    /** W3C design-token brand palette, absent until the product authors one. */
    brand?: ProductBrand;
    /** Logo kit, absent until the product has a logo (fall back to `icon`). */
    logo?: ProductLogo;
    selfHostable?: boolean;
    /** ISO release date. Absent means the product has not launched yet. */
    releaseDate?: string;
    /** Lifecycle status, e.g. "active" or "coming_soon". */
    status?: string;
    deploymentMethods: string[];
}
export interface PublicBundle {
    slug: string;
    name: string;
    description?: string;
    appGrants: Record<string, string>;
    monthlyPrice: number;
    yearlyPrice: number;
    /**
     * Monthly shared AI credit pool in whole credits (1 credit = $0.01 of retail
     * AI spend), spendable on any product's managed AI
     */
    monthlyAiCredits: number;
}
export interface PublicConnection {
    id: string;
    source: string;
    target: string;
    relations: string[];
    description?: string;
    status?: string;
}
export interface PublicCatalog {
    realms: PublicRealm[];
    products: PublicProduct[];
    bundles: PublicBundle[];
    connections: PublicConnection[];
}
type Nodes<T> = {
    nodes: T[];
};
interface CatalogGqlData {
    realms: Nodes<{
        slug: string;
        name: string;
        icon?: string | null;
        tagline?: string | null;
        description?: string | null;
    }>;
    products: Nodes<{
        slug: string;
        name: string;
        icon?: string | null;
        description?: string | null;
        tagline?: string | null;
        websiteUrl?: string | null;
        docsUrl?: string | null;
        repoUrl?: string | null;
        license?: string | null;
        brand?: ProductBrand | null;
        logo?: ProductLogo | null;
        selfHostable?: boolean | null;
        releaseDate?: string | null;
        status?: string | null;
        realm?: {
            slug: string;
        } | null;
        productDeploymentMethods: Nodes<{
            deploymentMethod?: {
                slug: string;
            } | null;
        }>;
    }>;
    bundles: Nodes<{
        slug: string;
        name: string;
        description?: string | null;
        appGrants: Record<string, string>;
        monthlyPrice: number;
        yearlyPrice: number;
        monthlyAiCredits?: number | null;
    }>;
    productLinks: Nodes<{
        slug: string;
        sourceProduct?: {
            slug: string;
        } | null;
        targetProduct?: {
            slug: string;
        } | null;
        description?: string | null;
        status?: string | null;
        productLinkRelations: Nodes<{
            relationType?: {
                slug: string;
            } | null;
        }>;
    }>;
}
/** Normalize the raw GraphQL catalog payload into flat arrays. */
export declare const normalizePublicCatalog: (data: CatalogGqlData) => PublicCatalog;
/** Namespace for Omni catalog data inside a DTCG `$extensions` block. */
export declare const BRAND_TOKENS_EXTENSION = "dev.omni.brand";
/**
 * A product's brand as a W3C Design Tokens (DTCG) file: the brand color as a
 * token, plus the product identity and logo kit under a namespaced
 * `$extensions` entry (the DTCG spec has no asset type, so tools that don't
 * know the namespace simply ignore it). The same shape Aura imports and the
 * omni.dev brand page offers for download.
 *
 * @see https://tr.designtokens.org/format
 */
export interface BrandTokens {
    $description: string;
    color: {
        brand: {
            primary: ColorToken;
        };
    };
    $extensions: {
        [BRAND_TOKENS_EXTENSION]: {
            productId: string;
            name: string;
            tagline?: string;
            websiteUrl?: string;
            logo?: ProductLogo;
        };
    };
}
/**
 * Convert a catalog product into its DTCG brand-token file. Returns undefined
 * for a product without a brand color, since a token file without its
 * primary token is not a usable brand kit.
 */
export declare const toBrandTokens: (product: PublicProduct) => BrandTokens | undefined;
export interface FetchPublicCatalogOptions {
    /** GraphQL endpoint. Defaults to the production omni-api. */
    url?: string;
    /** Fetch implementation, for tests or non-global-fetch runtimes. */
    fetch?: typeof globalThis.fetch;
}
/**
 * Fetch and normalize the public catalog from omni-api. Throws on a failed
 * request, a GraphQL error, or an empty payload; callers own their fallback.
 */
export declare const fetchPublicCatalog: (options?: FetchPublicCatalogOptions) => Promise<PublicCatalog>;
/**
 * How many days after its release a product counts as "new". Every surface
 * (website, docs, launcher) badges with this one window so they always agree
 */
export declare const NEW_PRODUCT_WINDOW_DAYS = 30;
/** A product's lifecycle badge, or null when it carries none. */
export type ProductLifecycleBadge = "new" | "coming_soon";
/**
 * The lifecycle badge to show for a product. A coming-soon product has not
 * launched, so it is never also "new", even with a release date set; a future
 * or unparseable release date is not "new" either.
 */
export declare const productLifecycleBadge: (product: Pick<PublicProduct, "status" | "releaseDate">, now?: number) => ProductLifecycleBadge | null;
export {};
