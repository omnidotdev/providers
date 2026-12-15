import { describe, expect, it } from "bun:test";

import {
  DEFAULT_CREDIT_COGS_MARKUP,
  creditsFromCostCents,
  isWithinLimit,
  tierFromEntitlements,
} from "./helpers";

import type { EntitlementValue, EntitlementsResponse } from "./interface";

const plan = (
  values: Record<string, EntitlementValue>,
): EntitlementsResponse => ({
  billingAccountId: "acct_1",
  entityType: "organization",
  entityId: "org_1",
  entitlementVersion: 1,
  entitlements: Object.entries(values).map(([featureKey, value]) => ({
    id: featureKey,
    productId: "app",
    featureKey,
    value,
    source: "subscription",
    validFrom: "2026-11-01T00:00:00Z",
    validUntil: null,
  })),
});

describe("isWithinLimit", () => {
  it("reads the numeric limits Aether sends", () => {
    expect(isWithinLimit(plan({ max_items: 5 }), "max_items", 4)).toBe(true);
    expect(isWithinLimit(plan({ max_items: 5 }), "max_items", 5)).toBe(false);
    expect(isWithinLimit(plan({ max_items: -1 }), "max_items", 1e9)).toBe(true);
  });

  it("enforces an explicit 0, numeric or string", () => {
    expect(isWithinLimit(plan({ max_items: 0 }), "max_items", 0)).toBe(false);
    expect(isWithinLimit(plan({ max_items: "0" }), "max_items", 0)).toBe(false);
  });

  it("never lifts the cap on a value that is not a limit", () => {
    const defaults = { max_items: { free: 1, team: 10 } };
    for (const value of ["lots", "", true, -7, Number.NaN]) {
      expect(
        isWithinLimit(
          plan({ tier: "free", max_items: value }),
          "max_items",
          5,
          defaults,
        ),
      ).toBe(false);
    }
  });

  it("reads the string sentinels", () => {
    expect(
      isWithinLimit(plan({ max_items: "unlimited" }), "max_items", 1e9),
    ).toBe(true);
    expect(isWithinLimit(plan({ max_items: "-1" }), "max_items", 1e9)).toBe(
      true,
    );
    expect(isWithinLimit(plan({ max_items: " 5 " }), "max_items", 5)).toBe(
      false,
    );
  });

  it("falls back to the tier default when the key is absent", () => {
    const defaults = { max_items: { free: 1, team: 10 } };
    expect(
      isWithinLimit(plan({ tier: "team" }), "max_items", 5, defaults),
    ).toBe(true);
    expect(
      isWithinLimit(plan({ tier: "free" }), "max_items", 5, defaults),
    ).toBe(false);
  });
});

describe("creditsFromCostCents", () => {
  it("defaults to the fleet markup (2.0)", () => {
    expect(DEFAULT_CREDIT_COGS_MARKUP).toBe(2);
    // 1.4 cents * 2.0 -> ceil -> 3
    expect(creditsFromCostCents(1.4)).toBe(3);
  });

  it("applies an explicit markup", () => {
    expect(creditsFromCostCents(5, 1)).toBe(5);
    expect(creditsFromCostCents(5, 2)).toBe(10);
    expect(creditsFromCostCents(5, 1.5)).toBe(8); // ceil(7.5)
  });

  it("rounds up so any nonzero cost charges at least one credit", () => {
    expect(creditsFromCostCents(0.01, 1)).toBe(1);
  });

  it("charges zero credits for zero or negative cost", () => {
    expect(creditsFromCostCents(0)).toBe(0);
    expect(creditsFromCostCents(-5)).toBe(0);
  });

  it("charges zero when the markup is non-positive", () => {
    expect(creditsFromCostCents(5, 0)).toBe(0);
  });
});

describe("tierFromEntitlements", () => {
  const options = {
    tiers: ["free", "pro", "team"] as const,
    fallback: "free" as const,
  };

  it("reads the granted tier", () => {
    expect(tierFromEntitlements(plan({ tier: "pro" }), options)).toBe("pro");
    expect(tierFromEntitlements(plan({ tier: " Team " }), options)).toBe(
      "team",
    );
  });

  it("prefers a product-scoped tier when asked", () => {
    expect(
      tierFromEntitlements(plan({ tier: "pro", "blink:tier": "team" }), {
        ...options,
        productId: "blink",
      }),
    ).toBe("team");
    expect(
      tierFromEntitlements(plan({ tier: "pro" }), {
        ...options,
        productId: "blink",
      }),
    ).toBe("pro");
  });

  it("falls back for no entitlements, an unknown tier, or a non-string", () => {
    expect(tierFromEntitlements(null, options)).toBe("free");
    expect(tierFromEntitlements(plan({}), options)).toBe("free");
    expect(tierFromEntitlements(plan({ tier: "enterprise" }), options)).toBe(
      "free",
    );
    expect(tierFromEntitlements(plan({ tier: 1 }), options)).toBe("free");
  });
});
