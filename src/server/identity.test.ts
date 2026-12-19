import { describe, expect, test } from "bun:test";

import {
  DEFAULT_TRUSTED_PROXY_HOPS,
  clientIp,
  clientIpKey,
  identityKey,
  rateLimitAddress,
} from "./identity";

/** Build an unsigned JWT (header.payload.signature) for a payload */
const makeJwt = (payload: Record<string, unknown>): string => {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(payload)}.sig`;
};

/** Minimal headers-like source from a plain record (case-insensitive get) */
const headers = (record: Record<string, string>) => ({
  get: (name: string) => record[name.toLowerCase()] ?? null,
});

describe("identityKey", () => {
  test("keys on the verified subject", () => {
    const key = identityKey({
      headers: headers({ "x-forwarded-for": "203.0.113.7" }),
      verifiedSubject: "idp-user-123",
    });
    expect(key).toBe("user:idp-user-123");
  });

  test("ignores an unverified Bearer token and keys on the client IP", () => {
    const token = makeJwt({ sub: "forged-user" });
    const key = identityKey({
      headers: headers({
        authorization: `Bearer ${token}`,
        "x-forwarded-for": "203.0.113.8",
      }),
      verifiedSubject: null,
    });
    expect(key).toBe("ip:203.0.113.8");
  });

  test("forged tokens with fresh subjects share one IP bucket", () => {
    const keys = new Set(
      Array.from({ length: 5 }, (_, i) =>
        identityKey({
          headers: headers({
            authorization: `Bearer ${makeJwt({ sub: `fake-${i}` })}`,
            "x-forwarded-for": "203.0.113.9",
          }),
          verifiedSubject: null,
        }),
      ),
    );
    expect([...keys]).toEqual(["ip:203.0.113.9"]);
  });

  test("falls back to the client IP when the subject is null or blank", () => {
    for (const verifiedSubject of [null, "", "   "]) {
      const key = identityKey({
        headers: headers({ "x-forwarded-for": "203.0.113.10" }),
        verifiedSubject,
      });
      expect(key).toBe("ip:203.0.113.10");
    }
  });

  test("the IP fallback honors the hop count and /64 bucketing", () => {
    const key = identityKey({
      headers: headers({
        "x-forwarded-for": "198.51.100.1, 2001:db8:abcd:12::7, 172.70.1.1",
      }),
      trustedProxyHops: 2,
      verifiedSubject: null,
    });
    expect(key).toBe("ip:2001:db8:abcd:12::/64");
  });

  test("requires the caller to state the verified subject", () => {
    // @ts-expect-error: verifiedSubject is required, so a caller upgrading from
    // the token-reading version fails to compile instead of losing per-user keys
    const key = identityKey({
      headers: headers({ "x-forwarded-for": "203.0.113.11" }),
    });
    expect(key).toBe("ip:203.0.113.11");
  });
});

describe("clientIp defaults", () => {
  test("defaults to one trusted proxy hop", () => {
    expect(DEFAULT_TRUSTED_PROXY_HOPS).toBe(1);
  });

  test("uses the right-most x-forwarded-for entry by default", () => {
    const ip = clientIp({
      headers: headers({ "x-forwarded-for": "198.51.100.1, 203.0.113.1" }),
    });
    expect(ip).toBe("203.0.113.1");
  });

  test("a spoofed left-most entry does not mint a fresh bucket by default", () => {
    const keys = new Set(
      Array.from({ length: 5 }, (_, i) =>
        clientIpKey({
          headers: headers({
            "x-forwarded-for": `198.51.100.${i}, 203.0.113.21`,
          }),
        }),
      ),
    );
    expect([...keys]).toEqual(["ip:203.0.113.21"]);
  });

  test("never reads x-real-ip", () => {
    const key = clientIpKey({
      headers: headers({ "x-real-ip": "198.51.100.99" }),
      socketIp: "203.0.113.2",
    });
    expect(key).toBe("ip:203.0.113.2");
  });

  test("uses the socket IP when no proxy headers are present", () => {
    const key = clientIpKey({ headers: headers({}), socketIp: "203.0.113.3" });
    expect(key).toBe("ip:203.0.113.3");
  });

  test("returns ip:unknown when nothing identifies the client", () => {
    expect(clientIpKey({ headers: headers({}) })).toBe("ip:unknown");
  });

  test("ignores proxy headers when trustProxy is false", () => {
    const key = clientIpKey({
      headers: headers({ "x-forwarded-for": "203.0.113.1" }),
      socketIp: "10.0.0.5",
      trustProxy: false,
    });
    expect(key).toBe("ip:10.0.0.5");
  });
});

describe("clientIp with trustedProxyHops", () => {
  test("one hop uses the entry the trusted proxy appended", () => {
    const ip = clientIp({
      headers: headers({ "x-forwarded-for": "203.0.113.10" }),
      trustedProxyHops: 1,
    });
    expect(ip).toBe("203.0.113.10");
  });

  test("a spoofed left-most entry does not change the derived IP", () => {
    const real = "203.0.113.20";
    const derived = ["198.51.100.1", "198.51.100.2", "10.0.0.1, 192.0.2.9"].map(
      (spoof) =>
        clientIp({
          headers: headers({ "x-forwarded-for": `${spoof}, ${real}` }),
          trustedProxyHops: 1,
        }),
    );
    expect(derived).toEqual([real, real, real]);
  });

  test("two hops skips the outer proxy and reads the client it saw", () => {
    const ip = clientIp({
      headers: headers({
        "x-forwarded-for": "198.51.100.66, 203.0.113.30, 172.70.1.1",
      }),
      trustedProxyHops: 2,
    });
    expect(ip).toBe("203.0.113.30");
  });

  test("a chain shorter than the hop count uses the left-most entry", () => {
    const ip = clientIp({
      headers: headers({ "x-forwarded-for": "203.0.113.40" }),
      trustedProxyHops: 2,
    });
    expect(ip).toBe("203.0.113.40");
  });

  test("ignores blank entries and surrounding whitespace", () => {
    const ip = clientIp({
      headers: headers({
        "x-forwarded-for": " 198.51.100.1 ,, 203.0.113.50 , ",
      }),
      trustedProxyHops: 1,
    });
    expect(ip).toBe("203.0.113.50");
  });

  test("zero or invalid hop counts use the socket address only", () => {
    for (const trustedProxyHops of [0, -1, 1.5, Number.NaN]) {
      const ip = clientIp({
        headers: headers({ "x-forwarded-for": "198.51.100.1, 203.0.113.60" }),
        socketIp: "10.0.0.8",
        trustedProxyHops,
      });
      expect(ip).toBe("10.0.0.8");
    }
  });

  test("trustProxy false wins over trustedProxyHops", () => {
    const ip = clientIp({
      headers: headers({ "x-forwarded-for": "203.0.113.70" }),
      socketIp: "10.0.0.9",
      trustProxy: false,
      trustedProxyHops: 1,
    });
    expect(ip).toBe("10.0.0.9");
  });

  test("clientIp keeps the full IPv6 address", () => {
    const ip = clientIp({
      headers: headers({ "x-forwarded-for": "2001:db8:abcd:12::1" }),
    });
    expect(ip).toBe("2001:db8:abcd:12::1");
  });
});

describe("rateLimitAddress", () => {
  test.each([
    ["2001:db8:abcd:12::1", "2001:db8:abcd:12::/64"],
    ["2001:DB8:ABCD:12:ffff:1:2:3", "2001:db8:abcd:12::/64"],
    ["2001:0db8:0000:0012:0:0:0:9", "2001:db8:0:12::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["64:ff9b::192.0.2.33", "64:ff9b:0:0::/64"],
  ])("counts IPv6 %p as its /64", (ip, bucket) => {
    expect(rateLimitAddress(ip)).toBe(bucket);
  });

  test.each([
    ["::ffff:192.0.2.1", "192.0.2.1"],
    ["::FFFF:192.0.2.1", "192.0.2.1"],
    ["::ffff:c000:201", "192.0.2.1"],
  ])(
    "counts an IPv4 address written as IPv6 (%p) as the IPv4 address",
    (ip, v4) => {
      expect(rateLimitAddress(ip)).toBe(v4);
    },
  );

  test.each(["203.0.113.5", "unknown", "not an address"])(
    "leaves %p as it is",
    (ip) => {
      expect(rateLimitAddress(ip)).toBe(ip);
    },
  );
});

describe("clientIpKey for IPv6 clients", () => {
  test("puts every address in one /64 in one bucket", () => {
    const keys = new Set(
      [
        "2001:db8:abcd:12::1",
        "2001:db8:abcd:12::2",
        "2001:db8:abcd:12:aaaa:bbbb:cccc:dddd",
      ].map((ip) =>
        clientIpKey({ headers: headers({ "x-forwarded-for": ip }) }),
      ),
    );
    expect([...keys]).toEqual(["ip:2001:db8:abcd:12::/64"]);
  });

  test("keeps neighboring /64s apart", () => {
    expect(
      clientIpKey({
        headers: headers({ "x-forwarded-for": "2001:db8:abcd:13::1" }),
      }),
    ).not.toBe(
      clientIpKey({
        headers: headers({ "x-forwarded-for": "2001:db8:abcd:12::1" }),
      }),
    );
  });

  test("an IPv4-mapped client shares the IPv4 bucket", () => {
    expect(
      clientIpKey({
        headers: headers({ "x-forwarded-for": "::ffff:203.0.113.5" }),
      }),
    ).toBe(
      clientIpKey({ headers: headers({ "x-forwarded-for": "203.0.113.5" }) }),
    );
  });

  test("buckets a socket address the same way", () => {
    expect(
      clientIpKey({ headers: headers({}), socketIp: "2001:db8:abcd:12::5" }),
    ).toBe("ip:2001:db8:abcd:12::/64");
  });
});
