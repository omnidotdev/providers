/**
 * Structured data (schema.org JSON-LD) for a page's head. Every Omni web app
 * describes itself once, in its root route, with {@link webSiteJsonLd} (or
 * {@link softwareApplicationJsonLd}) passed through {@link jsonLdScript}
 */
/**
 * JSON-LD text that is safe inside an inline `<script>`. These characters
 * only ever appear inside JSON strings, where the `\u` escape reads the same,
 * so text such as `</script>` in a user's bio cannot break out of the tag.
 * Use it instead of `JSON.stringify` for every `application/ld+json` script
 */
export declare const serializeJsonLd: (data: unknown) => string;
/** A head `scripts` entry for JSON-LD, as TanStack Router's `head()` takes it */
export interface JsonLdScript {
    type: "application/ld+json";
    children: string;
}
/**
 * A head script carrying JSON-LD, escaped for an inline `<script>`
 * @example
 * ```ts
 * head: () => ({ scripts: [jsonLdScript(webSiteJsonLd(app))] })
 * ```
 */
export declare const jsonLdScript: (data: unknown) => JsonLdScript;
/** Omni, as the publisher every product names */
export declare const OMNI_ORGANIZATION_JSONLD: {
    readonly "@type": "Organization";
    readonly "@id": "https://omni.dev/#organization";
    readonly name: "Omni";
    readonly url: "https://omni.dev";
};
/** What a site says about itself */
export interface SiteJsonLdInput {
    /** The product name, e.g. "Blink" */
    name: string;
    /** The site's canonical home URL */
    url: string;
    /** One or two sentences on what the product does */
    description?: string;
}
/**
 * The `@id` of a site's `WebSite` node, so its pages point at it rather than
 * restate it (`isPartOf: { "@id": webSiteId(app.url) }`)
 */
export declare const webSiteId: (url: string) => string;
/** A site as a schema.org `WebSite`, published by Omni */
export declare const webSiteJsonLd: ({ name, url, description }: SiteJsonLdInput) => {
    publisher: {
        readonly "@type": "Organization";
        readonly "@id": "https://omni.dev/#organization";
        readonly name: "Omni";
        readonly url: "https://omni.dev";
    };
    description: string;
    "@context": string;
    "@type": string;
    "@id": string;
    name: string;
    url: string;
} | {
    publisher: {
        readonly "@type": "Organization";
        readonly "@id": "https://omni.dev/#organization";
        readonly name: "Omni";
        readonly url: "https://omni.dev";
    };
    description?: undefined;
    "@context": string;
    "@type": string;
    "@id": string;
    name: string;
    url: string;
};
/** A web app as a schema.org `SoftwareApplication`, published by Omni */
export declare const softwareApplicationJsonLd: ({ name, url, description, applicationCategory, }: SiteJsonLdInput & {
    /** A schema.org application category; defaults to `BusinessApplication` */
    applicationCategory?: string;
}) => {
    applicationCategory: string;
    operatingSystem: string;
    publisher: {
        readonly "@type": "Organization";
        readonly "@id": "https://omni.dev/#organization";
        readonly name: "Omni";
        readonly url: "https://omni.dev";
    };
    description: string;
    "@context": string;
    "@type": string;
    name: string;
    url: string;
} | {
    applicationCategory: string;
    operatingSystem: string;
    publisher: {
        readonly "@type": "Organization";
        readonly "@id": "https://omni.dev/#organization";
        readonly name: "Omni";
        readonly url: "https://omni.dev";
    };
    description?: undefined;
    "@context": string;
    "@type": string;
    name: string;
    url: string;
};
