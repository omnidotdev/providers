import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";

import { createBillingProvider } from "../../src/billing";
import { AetherBillingProvider } from "../../src/billing/aether";
import { NoopBillingProvider } from "../../src/billing/noop";

import type { Mock } from "bun:test";

let warn: Mock<typeof console.warn>;

beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

describe("createBillingProvider", () => {
  it("should create noop provider by default without warning", () => {
    expect(createBillingProvider({})).toBeInstanceOf(NoopBillingProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should create an Aether provider with full config", () => {
    const provider = createBillingProvider({
      provider: "aether",
      baseUrl: "https://billing.test",
      appId: "runa",
    });

    expect(provider).toBeInstanceOf(AetherBillingProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should fall back to noop and warn when baseUrl is missing", () => {
    const provider = createBillingProvider({
      provider: "aether",
      appId: "runa",
      serviceApiKey: "secret-service-key",
    });

    expect(provider).toBeInstanceOf(NoopBillingProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("not set");
    expect(message).toContain("disabled");
    expect(message).not.toContain("secret-service-key");
  });

  it("should fall back to noop and warn when appId is missing", () => {
    const provider = createBillingProvider({
      provider: "aether",
      baseUrl: "https://billing.test",
    });

    expect(provider).toBeInstanceOf(NoopBillingProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("billing.test");
  });

  it("should never grant paid entitlements from the fallback", async () => {
    const provider = createBillingProvider({ provider: "aether" });

    expect(
      await provider.getEntitlementsResult("organization", "org-1", "runa"),
    ).toEqual({ status: "not_found" });
    expect(await provider.getEntitlements("organization", "org-1")).toBeNull();
    expect(
      await provider.checkEntitlement("organization", "org-1", "runa", "pro"),
    ).toBeNull();
    expect(
      (await provider.checkCredits("organization", "org-1", 1)).sufficient,
    ).toBe(false);
  });
});
