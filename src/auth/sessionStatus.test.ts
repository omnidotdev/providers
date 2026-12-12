import { describe, expect, it } from "bun:test";

import { hashIdpSession, needsSignIn } from "./sessionStatus";

describe("hashIdpSession", () => {
  it("is the unpadded base64url SHA-256 Gatekeeper answers with", async () => {
    // Pinned on both sides: Gatekeeper's /api/session/current must match
    expect(await hashIdpSession("abc")).toBe(
      "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0",
    );
  });

  it("differs per session", async () => {
    expect(await hashIdpSession("session-a")).not.toBe(
      await hashIdpSession("session-b"),
    );
  });
});

describe("needsSignIn", () => {
  it("is true only for a degraded or ended sign-in", () => {
    expect(needsSignIn("degraded")).toBe(true);
    expect(needsSignIn("ended")).toBe(true);
    expect(needsSignIn("active")).toBe(false);
    expect(needsSignIn(undefined)).toBe(false);
    expect(needsSignIn(null)).toBe(false);
  });
});
