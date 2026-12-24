import { describe, expect, it } from "bun:test";

import {
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_NAME,
  captureReferral,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCookieAttributes,
  serializeReferralCookie,
} from "./index";

const page = (search: string, hostname = "omni.dev", protocol = "https:") => ({
  location: { search, hostname, protocol },
  cookie: "",
});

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
});
