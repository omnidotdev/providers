/**
 * Structured data (schema.org JSON-LD) for a page's head. Every Omni web app
 * describes itself once, in its root route, with {@link webSiteJsonLd} (or
 * {@link softwareApplicationJsonLd}) passed through {@link jsonLdScript}
 */

/** Characters that could end or confuse an inline `<script>` */
const SCRIPT_UNSAFE: Record<string, string> = {
  "<": "\\u003c",
  ">": "\\u003e",
  "&": "\\u0026",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

/**
 * JSON-LD text that is safe inside an inline `<script>`. These characters
 * only ever appear inside JSON strings, where the `\u` escape reads the same,
 * so text such as `</script>` in a user's bio cannot break out of the tag.
 * Use it instead of `JSON.stringify` for every `application/ld+json` script
 */
export const serializeJsonLd = (data: unknown): string =>
  JSON.stringify(data).replace(
    /[<>&\u2028\u2029]/g,
    (char) => SCRIPT_UNSAFE[char] ?? char,
  );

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
export const jsonLdScript = (data: unknown): JsonLdScript => ({
  type: "application/ld+json",
  children: serializeJsonLd(data),
});

/** Omni, as the publisher every product names */
export const OMNI_ORGANIZATION_JSONLD = {
  "@type": "Organization",
  "@id": "https://omni.dev/#organization",
  name: "Omni",
  url: "https://omni.dev",
} as const;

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
export const webSiteId = (url: string): string =>
  `${url.replace(/\/+$/, "")}/#website`;

const describe = (description: string | undefined) => {
  const text = description?.trim();

  return text ? { description: text } : {};
};

/** A site as a schema.org `WebSite`, published by Omni */
export const webSiteJsonLd = ({ name, url, description }: SiteJsonLdInput) => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": webSiteId(url),
  name,
  url,
  ...describe(description),
  publisher: OMNI_ORGANIZATION_JSONLD,
});

/** A web app as a schema.org `SoftwareApplication`, published by Omni */
export const softwareApplicationJsonLd = ({
  name,
  url,
  description,
  applicationCategory = "BusinessApplication",
}: SiteJsonLdInput & {
  /** A schema.org application category; defaults to `BusinessApplication` */
  applicationCategory?: string;
}) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name,
  url,
  ...describe(description),
  applicationCategory,
  operatingSystem: "Web",
  publisher: OMNI_ORGANIZATION_JSONLD,
});
