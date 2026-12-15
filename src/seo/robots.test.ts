import { describe, expect, it } from "bun:test";

import { buildRobotsTxt, createRobotsHandler } from "./robots";

describe("buildRobotsTxt", () => {
  it("allows the site, skips private paths, and names the sitemap", () => {
    expect(
      buildRobotsTxt({
        comments: ["Blink", "https://blink.omni.dev"],
        disallow: ["/dashboard", "/api/"],
        sitemaps: ["https://blink.omni.dev/sitemap.xml"],
      }),
    ).toBe(
      [
        "# Blink",
        "# https://blink.omni.dev",
        "",
        "User-agent: *",
        "Allow: /",
        "Disallow: /dashboard",
        "Disallow: /api/",
        "",
        "Sitemap: https://blink.omni.dev/sitemap.xml",
        "",
      ].join("\n"),
    );
  });

  it("closes the whole site and names no sitemap when not indexable", () => {
    const text = buildRobotsTxt({
      indexable: false,
      disallow: ["/dashboard"],
      sitemaps: ["https://internal.omni.dev/sitemap.xml"],
    });

    expect(text).toBe("User-agent: *\nDisallow: /\n");
  });

  it("allows everything by default", () => {
    expect(buildRobotsTxt()).toBe("User-agent: *\nAllow: /\n");
  });

  it("rejects values that would inject extra lines", () => {
    expect(() => buildRobotsTxt({ disallow: ["/a\nAllow: /admin"] })).toThrow(
      TypeError,
    );
    expect(() => buildRobotsTxt({ comments: ["a\rb"] })).toThrow(TypeError);
    expect(() =>
      buildRobotsTxt({ sitemaps: ["https://x.dev/s.xml\nDisallow: /"] }),
    ).toThrow(TypeError);
  });

  it("rejects a disallowed path that is not root-relative", () => {
    expect(() => buildRobotsTxt({ disallow: ["dashboard"] })).toThrow(
      TypeError,
    );
  });
});

describe("createRobotsHandler", () => {
  it("serves plain text with a cache header", async () => {
    const response = createRobotsHandler({ disallow: ["/api/"] })();

    expect(response.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
    expect(await response.text()).toContain("Disallow: /api/");
  });

  it("fails when the module loads, not on the first crawl", () => {
    expect(() => createRobotsHandler({ disallow: ["nope"] })).toThrow(
      TypeError,
    );
  });
});
