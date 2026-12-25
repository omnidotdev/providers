import { describe, expect, it } from "bun:test";

import {
  REFERRAL_CODES_SEPARATOR,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_MAX_CODES,
  REFERRAL_COOKIE_NAME,
  canonicalReferralEmail,
  captureReferral,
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

/** Browse to each URL in turn, carrying the cookie like a browser would */
const visit = (...searches: string[]): string => {
  let cookie = "";
  for (const search of searches) {
    const target = page(search, cookie);
    captureReferral(target);
    cookie = target.cookie;
  }
  return cookie;
};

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
  it("builds a document.cookie string", () => {
    expect(
      serializeReferralCookie("jane", {
        hostname: "omni.dev",
        protocol: "https:",
      }),
    ).toBe(
      `${REFERRAL_COOKIE_NAME}=jane; Domain=.omni.dev; Path=/; Max-Age=2592000; SameSite=None; Secure`,
    );
  });

  it("omits Domain and Secure on local plain HTTP", () => {
    expect(
      serializeReferralCookie("jane", {
        hostname: "localhost",
        protocol: "http:",
      }),
    ).toBe("omni_ref=jane; Path=/; Max-Age=2592000; SameSite=Lax");
  });

  it("joins a list of codes newest first, deduplicated and capped", () => {
    expect(
      serializeReferralCookie(
        ["jane", "JANE", "bad_code", "john", "ann", "bob"],
        {
          hostname: "localhost",
          protocol: "http:",
        },
      ),
    ).toBe("omni_ref=jane.john.ann; Path=/; Max-Age=2592000; SameSite=Lax");
  });
});

describe("captureReferral", () => {
  it("stores a valid code from the URL", () => {
    const target = page("?utm_source=x&ref=Jane");

    expect(captureReferral(target)).toBe("jane");
    expect(target.cookie).toStartWith("omni_ref=jane; Domain=.omni.dev");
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

  it("extends an old single-code cookie and refreshes its lifetime", () => {
    const target = page("?ref=somesite", "theme=dark; omni_ref=jane");

    expect(captureReferral(target)).toBe("somesite");
    expect(target.cookie).toBe(
      "omni_ref=somesite.jane; Domain=.omni.dev; Path=/; Max-Age=2592000; SameSite=None; Secure",
    );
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
