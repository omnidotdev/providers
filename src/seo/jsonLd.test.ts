import { describe, expect, it } from "bun:test";

import {
  OMNI_ORGANIZATION_JSONLD,
  jsonLdScript,
  serializeJsonLd,
  softwareApplicationJsonLd,
  webSiteId,
  webSiteJsonLd,
} from "./jsonLd";

describe("serializeJsonLd", () => {
  it("cannot close the script tag it lives in", () => {
    const text = serializeJsonLd({ bio: "</script><script>alert(1)</script>" });

    expect(text).not.toContain("</script>");
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual({
      bio: "</script><script>alert(1)</script>",
    });
  });

  it("escapes ampersands and line separators but keeps the value", () => {
    const value = { name: "Tom & Jerry\u2028\u2029" };
    const text = serializeJsonLd(value);

    expect(text).not.toContain("&");
    expect(text).not.toMatch(/[\u2028\u2029]/);
    expect(JSON.parse(text)).toEqual(value);
  });
});

describe("jsonLdScript", () => {
  it("is a head script entry", () => {
    expect(jsonLdScript({ a: "<b>" })).toEqual({
      type: "application/ld+json",
      children: '{"a":"\\u003cb\\u003e"}',
    });
  });
});

describe("webSiteJsonLd", () => {
  it("describes the site, published by Omni", () => {
    expect(
      webSiteJsonLd({
        name: "Blink",
        url: "https://blink.omni.dev",
        description: " Links that look like you. ",
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": "https://blink.omni.dev/#website",
      name: "Blink",
      url: "https://blink.omni.dev",
      description: "Links that look like you.",
      publisher: OMNI_ORGANIZATION_JSONLD,
    });
  });

  it("leaves out an empty description", () => {
    expect(
      webSiteJsonLd({ name: "A", url: "https://a.dev", description: " " }),
    ).not.toHaveProperty("description");
  });
});

describe("webSiteId", () => {
  it("ignores a trailing slash", () => {
    expect(webSiteId("https://a.dev/")).toBe("https://a.dev/#website");
  });
});

describe("softwareApplicationJsonLd", () => {
  it("describes a web app", () => {
    expect(
      softwareApplicationJsonLd({
        name: "Trellis",
        url: "https://trellis.omni.dev",
        applicationCategory: "ProductivityApplication",
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Trellis",
      url: "https://trellis.omni.dev",
      applicationCategory: "ProductivityApplication",
      operatingSystem: "Web",
      publisher: OMNI_ORGANIZATION_JSONLD,
    });
  });
});
