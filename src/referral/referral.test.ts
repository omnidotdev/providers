import { describe, expect, it } from "bun:test";

import {
  REFERRAL_CAPTURED_AT_SEPARATOR,
  REFERRAL_CODES_SEPARATOR,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_MAX_CODES,
  REFERRAL_COOKIE_NAME,
  canonicalReferralEmail,
  captureReferral,
  capturedReferralCookieValue,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCodesFromCookieHeader,
  referralCookieAttributes,
  referralEmailSha256,
  serializeReferralCookie,
} from "./index";

const page = (
  search: string,
  cookie = "",
  hostname = "omni.dev",
  protocol = "https:",
) => ({
  location: { search, hostname, protocol },
  cookie,
});

const DAY = 86_400_000;

/** A fixed clock, so capture times are exact */
const NOW = Date.UTC(2026, 11, 25);

/** A capture time as stored in the cookie (base-36 epoch seconds) */
const stamp = (at: number) => Math.floor(at / 1000).toString(36);

/** One `code~capturedAt` entry of a cookie value */
const entry = (code: string, at: number) =>
  `${code}${REFERRAL_CAPTURED_AT_SEPARATOR}${stamp(at)}`;

/** The `omni_ref=<value>` part of a cookie string, as a browser sends it */
const pairOf = (cookie: string) => cookie.split(";")[0] ?? "";

/**
 * Browse to each URL in turn on the given day (days after NOW), carrying the
 * cookie like a browser would
 */
const visitOn = (...visits: [search: string, day: number][]): string => {
  let cookie = "";
  for (const [search, day] of visits) {
    const target = page(search, cookie);
    captureReferral(target, undefined, NOW + day * DAY);
    cookie = pairOf(target.cookie);
  }
  return cookie;
};

/** Browse to each URL in turn at NOW */
const visit = (...searches: string[]): string =>
  visitOn(...searches.map((search): [string, number] => [search, 0]));

describe("normalizeReferralCode", () => {
  it("trims and lowercases a valid code", () => {
    expect(normalizeReferralCode("  Jane-Doe ")).toBe("jane-doe");
  });

  it("reads a finite number as text", () => {
    expect(normalizeReferralCode(2026)).toBe("2026");
    expect(normalizeReferralCode(Number.NaN)).toBeNull();
  });

  it("rejects anything outside the code pattern", () => {
    for (const raw of ["a", "x".repeat(41), "jane_doe", "jane doe", "", null])
      expect(normalizeReferralCode(raw)).toBeNull();
  });
});

describe("referralCodeFromCookieHeader", () => {
  it("finds the code among other cookies", () => {
    expect(referralCodeFromCookieHeader("a=1; omni_ref=Jane-Doe; b=2")).toBe(
      "jane-doe",
    );
  });

  it("takes the first valid copy and skips invalid ones", () => {
    expect(
      referralCodeFromCookieHeader(
        "omni_ref=%E0%A4%A; omni_ref=bad_code; omni_ref=jane; omni_ref=john",
      ),
    ).toBe("jane");
  });

  it("returns null without the cookie", () => {
    expect(referralCodeFromCookieHeader("omni_refx=jane")).toBeNull();
    expect(referralCodeFromCookieHeader(undefined)).toBeNull();
  });

  it("returns the newest code from a multi-code value", () => {
    expect(
      referralCodeFromCookieHeader("a=1; omni_ref=somesite.jane.john; b=2"),
    ).toBe("somesite");
  });
});

describe("referralCodesFromCookieHeader", () => {
  it("separates codes with a character outside the code alphabet", () => {
    expect(REFERRAL_CODES_SEPARATOR).toBe(".");
    expect(normalizeReferralCode(`a${REFERRAL_CODES_SEPARATOR}b`)).toBeNull();
    expect(encodeURIComponent(REFERRAL_CODES_SEPARATOR)).toBe(
      REFERRAL_CODES_SEPARATOR,
    );
  });

  it("reads codes newest first among other cookies", () => {
    expect(
      referralCodesFromCookieHeader(
        "session=abc; omni_ref=somesite.jane.john; theme=dark",
      ),
    ).toEqual(["somesite", "jane", "john"]);
  });

  it("reads the old single-code value as a list of one", () => {
    expect(referralCodesFromCookieHeader("omni_ref=Jane-Doe")).toEqual([
      "jane-doe",
    ]);
  });

  it("drops invalid entries, deduplicates and caps", () => {
    expect(
      referralCodesFromCookieHeader(
        "omni_ref=jane..bad_code.JANE.john.x.ann.bob",
      ),
    ).toEqual(["jane", "john", "ann"]);
  });

  it("reads an encoded separator", () => {
    expect(referralCodesFromCookieHeader("omni_ref=jane%2Ejohn")).toEqual([
      "jane",
      "john",
    ]);
  });

  it("takes the first copy holding a valid code", () => {
    expect(
      referralCodesFromCookieHeader(
        "omni_ref=%E0%A4%A; omni_ref=bad_code; omni_ref=jane.john; omni_ref=ann",
      ),
    ).toEqual(["jane", "john"]);
  });

  it("returns an empty list without the cookie", () => {
    expect(referralCodesFromCookieHeader("omni_refx=jane")).toEqual([]);
    expect(referralCodesFromCookieHeader("")).toEqual([]);
    expect(referralCodesFromCookieHeader(null)).toEqual([]);
  });
});

describe("capture times in the cookie", () => {
  it("separates a code from its capture time outside the code alphabet", () => {
    expect(REFERRAL_CAPTURED_AT_SEPARATOR).toBe("~");
    expect(
      normalizeReferralCode(`a${REFERRAL_CAPTURED_AT_SEPARATOR}b`),
    ).toBeNull();
    expect(encodeURIComponent(REFERRAL_CAPTURED_AT_SEPARATOR)).toBe(
      REFERRAL_CAPTURED_AT_SEPARATOR,
    );
  });

  it("keeps each code for 30 days after its own capture", () => {
    const header = `omni_ref=${entry("jane", NOW - 5 * DAY)}.${entry("john", NOW - 30 * DAY)}.${entry("ann", NOW - 30 * DAY - 1000)}`;

    expect(referralCodesFromCookieHeader(header, NOW)).toEqual([
      "jane",
      "john",
    ]);
  });

  it("reads timestamp-less entries as captured now", () => {
    const header = `omni_ref=jane.${entry("john", NOW - 40 * DAY)}.ann`;

    expect(referralCodesFromCookieHeader(header, NOW)).toEqual(["jane", "ann"]);
  });

  it("ignores entries with a malformed capture time", () => {
    const header = [
      "omni_ref=jane~",
      "john~!!",
      "ann~zzzzzzzzz",
      "bob~1.5",
      `zed~${stamp(NOW)}~x`,
      entry("lin", NOW),
    ].join(".");

    expect(referralCodesFromCookieHeader(header, NOW)).toEqual(["lin"]);
  });

  it("never fails on a value that is only malformed entries", () => {
    expect(referralCodesFromCookieHeader("omni_ref=~.~~.jane~@", NOW)).toEqual(
      [],
    );
    expect(referralCodeFromCookieHeader("omni_ref=~", NOW)).toBeNull();
  });

  it("counts a capture time ahead of the clock as now", () => {
    const header = `omni_ref=${entry("jane", NOW + 2 * DAY)}`;

    expect(referralCodesFromCookieHeader(header, NOW)).toEqual(["jane"]);
    expect(capturedReferralCookieValue("john", header, NOW)).toBe(
      `${entry("john", NOW)}.${entry("jane", NOW)}`,
    );
  });

  it("reads an encoded value", () => {
    const value = encodeURIComponent(`${entry("jane", NOW)}.john`);

    expect(referralCodesFromCookieHeader(`omni_ref=${value}`, NOW)).toEqual([
      "jane",
      "john",
    ]);
  });

  it("skips a duplicate cookie whose codes have all expired", () => {
    const header = [
      `omni_ref=${entry("jane", NOW - 40 * DAY)}`,
      "theme=dark",
      `omni_ref=${entry("john", NOW - DAY)}.${entry("ann", NOW - 3 * DAY)}`,
      `omni_ref=${entry("bob", NOW)}`,
    ].join("; ");

    expect(referralCodesFromCookieHeader(header, NOW)).toEqual(["john", "ann"]);
  });

  it("returns an empty list when every code has expired", () => {
    expect(
      referralCodesFromCookieHeader(
        `omni_ref=${entry("jane", NOW - 31 * DAY)}`,
        NOW,
      ),
    ).toEqual([]);
  });
});

describe("capturedReferralCookieValue", () => {
  it("puts the code first, keeping unexpired codes with their capture times", () => {
    const header = `session=x; omni_ref=${entry("jane", NOW - 3 * DAY)}.${entry("john", NOW - 31 * DAY)}`;

    expect(capturedReferralCookieValue("Ann", header, NOW)).toBe(
      `${entry("ann", NOW)}.${entry("jane", NOW - 3 * DAY)}`,
    );
  });

  it("moves a code already held to the front with a fresh capture time", () => {
    const header = `omni_ref=${entry("jane", NOW - DAY)}.${entry("john", NOW - 2 * DAY)}`;

    expect(capturedReferralCookieValue("john", header, NOW)).toBe(
      `${entry("john", NOW)}.${entry("jane", NOW - DAY)}`,
    );
  });

  it("starts a cookie without one and rejects an invalid code", () => {
    expect(capturedReferralCookieValue("jane", undefined, NOW)).toBe(
      entry("jane", NOW),
    );
    expect(capturedReferralCookieValue("bad_code", "omni_ref=jane", NOW)).toBe(
      null,
    );
  });
});

describe("referralCookieAttributes", () => {
  it("spans the shared domain and allows cross-site sends over HTTPS", () => {
    expect(
      referralCookieAttributes({ hostname: "identity.omni.dev", secure: true }),
    ).toEqual({
      domain: ".omni.dev",
      path: "/",
      maxAge: REFERRAL_COOKIE_MAX_AGE,
      sameSite: "none",
      secure: true,
      httpOnly: false,
    });
  });

  it("covers the apex too", () => {
    expect(
      referralCookieAttributes({ hostname: "omni.dev", secure: true }).domain,
    ).toBe(".omni.dev");
  });

  it("stays host-only elsewhere and falls back to Lax over plain HTTP", () => {
    const attributes = referralCookieAttributes({
      hostname: "localhost",
      secure: false,
    });

    expect(attributes.domain).toBeUndefined();
    expect(attributes.sameSite).toBe("lax");
    expect(attributes.secure).toBe(false);
  });

  it("never treats a look-alike host as the shared domain", () => {
    expect(
      referralCookieAttributes({ hostname: "evilomni.dev", secure: true })
        .domain,
    ).toBeUndefined();
  });

  it("takes another shared domain", () => {
    expect(
      referralCookieAttributes({
        hostname: "auth.example.com",
        secure: true,
        domain: "example.com",
      }).domain,
    ).toBe(".example.com");
  });
});

describe("serializeReferralCookie", () => {
  const local = { hostname: "localhost", protocol: "http:" };

  it("builds a document.cookie string with the capture time", () => {
    expect(
      serializeReferralCookie(
        "jane",
        { hostname: "omni.dev", protocol: "https:" },
        undefined,
        NOW,
      ),
    ).toBe(
      `${REFERRAL_COOKIE_NAME}=${entry("jane", NOW)}; Domain=.omni.dev; Path=/; Max-Age=2592000; SameSite=None; Secure`,
    );
  });

  it("writes a value that needs no encoding", () => {
    const cookie = serializeReferralCookie(["jane", "john"], local);
    const value = pairOf(cookie).slice(`${REFERRAL_COOKIE_NAME}=`.length);

    expect(encodeURIComponent(value)).toBe(value);
    expect(value).toMatch(/^[a-z0-9-]+~[0-9a-z]+\.[a-z0-9-]+~[0-9a-z]+$/);
  });

  it("omits Domain and Secure on local plain HTTP", () => {
    expect(serializeReferralCookie("jane", local, undefined, NOW)).toBe(
      `omni_ref=${entry("jane", NOW)}; Path=/; Max-Age=2592000; SameSite=Lax`,
    );
  });

  it("joins a list of codes newest first, deduplicated and capped", () => {
    expect(
      serializeReferralCookie(
        ["jane", "JANE", "bad_code", "john", "ann", "bob"],
        local,
        undefined,
        NOW,
      ),
    ).toBe(
      `omni_ref=${entry("jane", NOW)}.${entry("john", NOW)}.${entry("ann", NOW)}; Path=/; Max-Age=2592000; SameSite=Lax`,
    );
  });

  it("drops expired entries and expires 30 days after the newest capture", () => {
    expect(
      serializeReferralCookie(
        [
          { code: "jane", capturedAt: NOW - 2 * DAY },
          { code: "john", capturedAt: NOW - 31 * DAY },
        ],
        local,
        undefined,
        NOW,
      ),
    ).toBe(
      `omni_ref=${entry("jane", NOW - 2 * DAY)}; Path=/; Max-Age=${REFERRAL_COOKIE_MAX_AGE - 2 * 86_400}; SameSite=Lax`,
    );
  });

  it("clears the cookie when nothing is left to keep", () => {
    expect(
      serializeReferralCookie(
        [{ code: "jane", capturedAt: NOW - 31 * DAY }],
        local,
        undefined,
        NOW,
      ),
    ).toBe("omni_ref=; Path=/; Max-Age=0; SameSite=Lax");
  });
});

describe("captureReferral", () => {
  it("stores a valid code from the URL", () => {
    const target = page("?utm_source=x&ref=Jane");

    expect(captureReferral(target, undefined, NOW)).toBe("jane");
    expect(target.cookie).toStartWith(
      `omni_ref=${entry("jane", NOW)}; Domain=.omni.dev`,
    );
  });

  it("leaves the cookie alone without a valid code", () => {
    for (const search of ["", "?ref=", "?ref=bad_code"]) {
      const target = page(search);

      expect(captureReferral(target)).toBeNull();
      expect(target.cookie).toBe("");
    }
  });

  it("keeps a partner code when a site adds its own ref tag", () => {
    const cookie = visit("?ref=jane", "?ref=somesite");

    expect(referralCodesFromCookieHeader(cookie)).toEqual(["somesite", "jane"]);
    expect(referralCodeFromCookieHeader(cookie)).toBe("somesite");
  });

  it("moves a repeated code to the front without duplicating it", () => {
    expect(
      referralCodesFromCookieHeader(
        visit("?ref=jane", "?ref=john", "?ref=Jane"),
      ),
    ).toEqual(["jane", "john"]);
  });

  it(`keeps at most ${REFERRAL_COOKIE_MAX_CODES} codes, dropping the oldest`, () => {
    expect(
      referralCodesFromCookieHeader(
        visit("?ref=ann", "?ref=bob", "?ref=jane", "?ref=john"),
      ),
    ).toEqual(["john", "jane", "bob"]);
  });

  it("extends an old single-code cookie, stamping its code as of now", () => {
    const target = page("?ref=somesite", "theme=dark; omni_ref=jane");

    expect(captureReferral(target, undefined, NOW)).toBe("somesite");
    expect(target.cookie).toBe(
      `omni_ref=${entry("somesite", NOW)}.${entry("jane", NOW)}; Domain=.omni.dev; Path=/; Max-Age=2592000; SameSite=None; Secure`,
    );
  });

  it("extends an old code list, stamping its codes as of now", () => {
    const target = page("?ref=ann", "omni_ref=jane.john");

    captureReferral(target, undefined, NOW);
    expect(pairOf(target.cookie)).toBe(
      `omni_ref=${entry("ann", NOW)}.${entry("jane", NOW)}.${entry("john", NOW)}`,
    );
  });

  it("never extends an older code when a newer one is captured", () => {
    // A partner link on day 0, an outside site's tag on day 25
    const cookie = visitOn(["?ref=jane", 0], ["?ref=somesite", 25]);

    expect(cookie).toBe(
      `omni_ref=${entry("somesite", NOW + 25 * DAY)}.${entry("jane", NOW)}`,
    );
    expect(referralCodesFromCookieHeader(cookie, NOW + 29 * DAY)).toEqual([
      "somesite",
      "jane",
    ]);

    // Sign-up on day 50: only the day-25 tag is still within 30 days
    expect(referralCodesFromCookieHeader(cookie, NOW + 50 * DAY)).toEqual([
      "somesite",
    ]);
    expect(referralCodeFromCookieHeader(cookie, NOW + 56 * DAY)).toBeNull();
  });

  it("drops an expired code when capturing a new one", () => {
    const cookie = visitOn(["?ref=jane", 0], ["?ref=somesite", 31]);

    expect(cookie).toBe(`omni_ref=${entry("somesite", NOW + 31 * DAY)}`);
  });

  it("refreshes only the code captured again", () => {
    const cookie = visitOn(
      ["?ref=jane", 0],
      ["?ref=john", 10],
      ["?ref=Jane", 20],
    );

    expect(cookie).toBe(
      `omni_ref=${entry("jane", NOW + 20 * DAY)}.${entry("john", NOW + 10 * DAY)}`,
    );
    expect(referralCodesFromCookieHeader(cookie, NOW + 45 * DAY)).toEqual([
      "jane",
    ]);
  });

  it("leaves stored codes alone on a page without a code", () => {
    const target = page("?utm_source=x", "omni_ref=jane.john");

    expect(captureReferral(target)).toBeNull();
    expect(target.cookie).toBe("omni_ref=jane.john");
  });
});

describe("canonicalReferralEmail", () => {
  it("trims and lowercases", () => {
    expect(canonicalReferralEmail("  Jane@Example.COM ")).toBe(
      "jane@example.com",
    );
  });

  it("drops a plus tag on any domain", () => {
    expect(canonicalReferralEmail("jane+omni@x.com")).toBe("jane@x.com");
    expect(canonicalReferralEmail("Jane+A+B@X.com")).toBe("jane@x.com");
  });

  it("keeps dots outside Gmail", () => {
    expect(canonicalReferralEmail("jane.doe+x@x.com")).toBe("jane.doe@x.com");
  });

  it("drops dots for Gmail and reads googlemail.com as gmail.com", () => {
    expect(canonicalReferralEmail("J.a.n.e+omni@gmail.com")).toBe(
      "jane@gmail.com",
    );
    expect(canonicalReferralEmail("jane.doe@GoogleMail.com")).toBe(
      "janedoe@gmail.com",
    );
  });

  it("leaves a value without a usable @ trimmed and lowercased", () => {
    expect(canonicalReferralEmail(" Jane+x.Doe ")).toBe("jane+x.doe");
    expect(canonicalReferralEmail("@gmail.com")).toBe("@gmail.com");
    expect(canonicalReferralEmail("jane@")).toBe("jane@");
    expect(canonicalReferralEmail("")).toBe("");
  });

  it("never empties the local part", () => {
    expect(canonicalReferralEmail("+tag@x.com")).toBe("+tag@x.com");
    expect(canonicalReferralEmail("...@gmail.com")).toBe("...@gmail.com");
  });
});

describe("referralEmailSha256", () => {
  const plain = (value: string) =>
    new Bun.CryptoHasher("sha256").update(value).digest("hex");

  it("matches a known sha256 vector", async () => {
    expect(await referralEmailSha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("hashes the trimmed, lowercased address by default", async () => {
    expect(await referralEmailSha256("  Jane+Omni@Gmail.com ")).toBe(
      plain("jane+omni@gmail.com"),
    );
  });

  it("hashes the canonical address on request", async () => {
    const hash = await referralEmailSha256("  J.ane+Omni@GoogleMail.com ", {
      canonical: true,
    });

    expect(hash).toBe(plain("jane@gmail.com"));
    expect(hash).toBe(
      await referralEmailSha256("jane@gmail.com", { canonical: true }),
    );
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
