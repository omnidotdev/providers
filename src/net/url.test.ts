import { describe, expect, test } from "bun:test";

import { SafeFetchError } from "./errors";
import { checkUrl } from "./url";

import type { SafeFetchErrorCode } from "./errors";
import type { UrlPolicy } from "./url";

/** The code a URL is refused with, or null when it passes */
const refusal = (
  raw: string | URL,
  policy?: UrlPolicy,
): SafeFetchErrorCode | null => {
  try {
    checkUrl(raw, policy);
    return null;
  } catch (err) {
    if (err instanceof SafeFetchError) return err.code;
    throw err;
  }
};

/** An HTTP connector's policy: no query, public IP literals allowed */
const CONNECTOR: UrlPolicy = { allowQuery: false, allowIpLiterals: true };

describe("checkUrl defaults", () => {
  test("accepts a public https URL with a query", () => {
    const url = checkUrl("https://links.example.com/juno?ref=bio#top");
    expect(url.host).toBe("links.example.com");
  });

  test("accepts a parsed URL", () => {
    expect(checkUrl(new URL("https://juno.fm/")).href).toBe("https://juno.fm/");
  });

  test.each([
    ["not a url", "invalid_url"],
    ["", "invalid_url"],
    ["http://links.example.com/juno", "scheme_not_allowed"],
    ["ftp://links.example.com/juno", "scheme_not_allowed"],
    ["file:///etc/passwd", "scheme_not_allowed"],
    ["javascript:alert(1)", "scheme_not_allowed"],
    ["https://links.example.com:8443/juno", "port_not_allowed"],
    ["https://user:pass@links.example.com/juno", "credentials_in_url"],
    ["https://user@links.example.com/juno", "credentials_in_url"],
    // a domain is expected, never an IP literal, private or not
    ["https://127.0.0.1/", "blocked_host"],
    ["https://[::1]/", "blocked_host"],
    ["https://169.254.169.254/latest/meta-data", "blocked_host"],
    ["https://2130706433/", "blocked_host"],
    ["https://0x7f.1/", "blocked_host"],
    ["https://8.8.8.8/", "blocked_host"],
    ["https://[::ffff:127.0.0.1]/", "blocked_host"],
    // names that only resolve on a private network
    ["https://localhost/", "blocked_host"],
    ["https://localhost./", "blocked_host"],
    ["https://api.localhost/", "blocked_host"],
    ["https://kubernetes.default.svc/", "blocked_host"],
    ["https://api.default.svc.cluster.local/", "blocked_host"],
    ["https://printer.local/", "blocked_host"],
    ["https://db.internal/", "blocked_host"],
    ["https://metadata/", "blocked_host"],
    ["https://intranet/", "blocked_host"],
  ] as const)("refuses %s with %s", (url, code) => {
    expect(refusal(url)).toBe(code);
  });

  test("the standard port, written out, is the standard port", () => {
    expect(refusal("https://links.example.com:443/juno")).toBeNull();
  });

  test("messages are safe to show and name what to fix", () => {
    const message = (raw: string, policy?: UrlPolicy) => {
      try {
        checkUrl(raw, policy);
      } catch (err) {
        return (err as Error).message;
      }
      return null;
    };

    expect(message("nope")).toBe("Enter a valid URL");
    expect(message("http://a.example.com/")).toBe("Use an https:// URL");
    expect(message("https://a.example.com:8443/")).toBe(
      "Use the standard https port (443)",
    );
    expect(message("https://10.0.0.5/", CONNECTOR)).toBe(
      "This address is not reachable",
    );
    expect(message("https://db.internal/")).toBe(
      "This address is not reachable",
    );
  });
});

describe("checkUrl for an HTTP connector (no query, IP literals allowed)", () => {
  test.each([
    "https://stats.example.com/api/stats",
    "https://93.184.216.34/api/stats",
    "https://[2606:4700::6810:84e5]/api/stats",
  ])("accepts %s", (url) => {
    expect(refusal(url, CONNECTOR)).toBeNull();
  });

  test.each([
    ["http://stats.example.com/", "scheme_not_allowed"],
    ["ftp://stats.example.com/", "scheme_not_allowed"],
    ["not a url", "invalid_url"],
    ["https://user:pass@stats.example.com/", "credentials_in_url"],
    ["https://stats.example.com:8443/", "port_not_allowed"],
    ["https://stats.example.com/api/stats?key=secret", "query_not_allowed"],
    // an empty query or fragment marker is still refused
    ["https://stats.example.com/api/stats?", "query_not_allowed"],
    ["https://stats.example.com/api/stats#", "query_not_allowed"],
    ["https://stats.example.com/api/stats#token=secret", "query_not_allowed"],
    ["https://localhost/", "blocked_host"],
    ["https://api.localhost/", "blocked_host"],
    ["https://api.default.svc/", "blocked_host"],
    ["https://api.default.svc.cluster.local/", "blocked_host"],
    ["https://printer.local/", "blocked_host"],
    ["https://db.internal/", "blocked_host"],
    ["https://intranet/", "blocked_host"],
    // a private IP literal is refused for its address
    ["https://10.0.0.5/", "blocked_address"],
    ["https://[::1]/", "blocked_address"],
    ["https://169.254.169.254/", "blocked_address"],
    ["https://100.64.0.1/", "blocked_address"],
    ["https://[::ffff:169.254.169.254]/", "blocked_address"],
    ["https://[64:ff9b::a9fe:a9fe]/", "blocked_address"],
  ] as const)("refuses %s with %s", (url, code) => {
    expect(refusal(url, CONNECTOR)).toBe(code);
  });
});

describe("checkUrl with operator-trusted hosts", () => {
  const trusted: UrlPolicy = {
    ...CONNECTOR,
    trustedHosts: ["stats", "Metrics.Internal."],
  };

  test.each([
    "http://stats:8080/api/stats",
    "https://stats/api/stats",
    "https://metrics.internal/api/stats",
    "http://METRICS.internal/api/stats",
    "http://metrics.internal.:9090/api/stats",
  ])("accepts %s", (url) => {
    expect(refusal(url, trusted)).toBeNull();
  });

  test.each([
    // only the listed names, never a look-alike
    ["http://other:8080/", "scheme_not_allowed"],
    ["https://other:8080/", "port_not_allowed"],
    ["https://stats.internal/", "blocked_host"],
    ["https://stats.example.com:8080/", "port_not_allowed"],
    // the credential and query rules still apply
    ["http://stats:8080/api/stats?key=secret", "query_not_allowed"],
    ["http://user:pass@stats/", "credentials_in_url"],
    // only web schemes
    ["ftp://stats/", "scheme_not_allowed"],
    ["file://stats/etc/passwd", "scheme_not_allowed"],
  ] as const)("refuses %s with %s", (url, code) => {
    expect(refusal(url, trusted)).toBe(code);
  });
});

describe("checkUrl with any port (a crawler, a webhook)", () => {
  const anyPort: UrlPolicy = {
    requireHttps: false,
    allowedPorts: "any",
    allowIpLiterals: true,
  };

  test.each([
    "https://shop.example.com:8443/",
    "http://hooks.example.com:9000/runa",
    "http://93.184.216.34:8080/",
  ])("accepts %s", (url) => {
    expect(refusal(url, anyPort)).toBeNull();
  });

  test.each([
    ["http://127.0.0.1:8080/", "blocked_address"],
    ["http://[::1]:3000/", "blocked_address"],
    ["http://169.254.169.254:80/latest", "blocked_address"],
    ["http://localhost:4000/authz", "blocked_host"],
    ["http://kubernetes.default:443/", "blocked_host"],
    ["http://metadata.goog/computeMetadata/v1", "blocked_host"],
  ] as const)("still refuses %s with %s", (url, code) => {
    expect(refusal(url, anyPort)).toBe(code);
  });
});

describe("checkUrl for a favicon fetcher (http or https, standard web ports)", () => {
  const favicon: UrlPolicy = {
    requireHttps: false,
    allowedPorts: [80, 443],
    allowIpLiterals: true,
  };

  test.each([
    "http://example.com/",
    "https://example.com/favicon.ico?v=2",
    "http://example.com:443/",
    "https://example.com:80/",
    "http://93.184.216.34/favicon.ico",
  ])("accepts %s", (url) => {
    expect(refusal(url, favicon)).toBeNull();
  });

  test.each([
    ["ftp://example.com/", "scheme_not_allowed"],
    ["https://example.com:8080/", "port_not_allowed"],
    ["http://example.com:22/", "port_not_allowed"],
    ["http://127.0.0.1/", "blocked_address"],
    ["http://[fd00::1]/", "blocked_address"],
    ["http://localhost/", "blocked_host"],
    ["http://user:pass@example.com/", "credentials_in_url"],
  ] as const)("refuses %s with %s", (url, code) => {
    expect(refusal(url, favicon)).toBe(code);
  });

  test("names both schemes when http is allowed", () => {
    expect(() => checkUrl("ftp://example.com/", favicon)).toThrow(
      "Use an http:// or https:// URL",
    );
  });
});
