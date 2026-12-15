import type { EntitlementValue, EntitlementsResponse } from "./interface";

/**
 * Check if a current count is within an entitlement limit.
 * Standalone function (not a method on BillingProvider) since it
 * composes entitlements with a current count only the product knows.
 *
 * @param entitlements - Entitlements response from the billing provider
 * @param featureKey - The limit key to check (e.g., "max_projects")
 * @param currentCount - Current count of the resource
 * @param defaultLimits - Product-specific default limits by tier
 * @returns true if within limit, false if over limit
 */
/**
 * An explicit entitlement limit: a non-negative number, or -1 for unlimited
 * (the number -1, or the string "-1" or "unlimited"). Null when the value is
 * absent or is not a limit
 */
const parseLimit = (value: EntitlementValue | undefined): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) && (value >= 0 || value === -1)
      ? value
      : null;
  }
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "") return null;
  if (normalized === "unlimited") return -1;
  return parseLimit(Number(normalized));
};

/**
 * The raw tier an entitlements response grants: the product-scoped
 * `<productId>:tier` entitlement when there is one, else the plain `tier`.
 * Null when neither carries a string
 */
const tierValue = (
  entitlements: EntitlementsResponse | null | undefined,
  productId?: string,
): string | null => {
  const keys = productId ? [`${productId}:tier`, "tier"] : ["tier"];
  for (const key of keys) {
    const value = entitlements?.entitlements.find(
      (e) => e.featureKey === key,
    )?.value;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
};

/**
 * The plan tier an entitlements response grants, as one of the product's own
 * tiers. Anything else (no entitlements, a billing outage, a tier this product
 * does not know) reads as `fallback`, so a garbled value can never unlock a
 * paid tier
 *
 * @param entitlements - Entitlements response from the billing provider
 * @param options.tiers - The product's tiers, as the omni-api catalog names them
 * @param options.fallback - The tier to assume, usually "free"
 * @param options.productId - Catalog product id, to prefer a `<productId>:tier` entitlement
 * @example
 * ```ts
 * const tier = tierFromEntitlements(await billing.getEntitlements(...), {
 *   tiers: ["free", "pro", "team"],
 *   fallback: "free",
 * });
 * ```
 */
const tierFromEntitlements = <Tier extends string>(
  entitlements: EntitlementsResponse | null | undefined,
  {
    tiers,
    fallback,
    productId,
  }: { tiers: readonly Tier[]; fallback: Tier; productId?: string },
): Tier => {
  const value = tierValue(entitlements, productId)?.toLowerCase();
  return tiers.find((tier) => tier === value) ?? fallback;
};

const isWithinLimit = (
  entitlements: EntitlementsResponse | null,
  featureKey: string,
  currentCount: number,
  defaultLimits?: Record<string, Record<string, number>>,
): boolean => {
  if (!entitlements) {
    // No entitlements available — check default free tier limits
    const freeLimit = defaultLimits?.[featureKey]?.free;
    if (freeLimit === undefined || freeLimit === -1) return true;
    return currentCount < freeLimit;
  }

  // Find the entitlement value for this feature
  const entitlement = entitlements.entitlements.find(
    (e) => e.featureKey === featureKey,
  );

  // Aether sends limits as JSON numbers, so an explicit 0 is a real cap. A
  // value that is not a limit (garbled, negative, a boolean) never lifts the
  // cap: it falls through to the tier default below
  const explicit = parseLimit(entitlement?.value);
  if (explicit !== null) {
    return explicit === -1 || currentCount < explicit;
  }

  // No specific entitlement found — look up tier-based default
  if (defaultLimits) {
    const tier = tierValue(entitlements) ?? "free";
    const limit = defaultLimits[featureKey]?.[tier];

    if (limit === undefined || limit === -1) return true;
    return currentCount < limit;
  }

  // No limit found anywhere — allow
  return true;
};

/**
 * Retail US cents per credit: the one fleet definition of the credit unit.
 * 1 credit = $0.01 of retail (post-markup) spend, everywhere a credit is shown
 * or estimated. Every cents/USD/credit conversion in this package derives from
 * it. See plans/2026-11-12-fleet-ai-billing-ecosystem-design.md
 */
const CENTS_PER_CREDIT = 1;

/**
 * Default markup from real model spend to billable credits, shared across the
 * fleet. A credit is a retail unit, not raw cost: 2.0 yields ~50% gross margin
 * over model spend (the standard 1.3-3x range for resold inference). Products
 * meter AI usage against this; a live product mid-transition can pass a lower
 * markup until it grandfathers existing subscribers. See
 * plans/2026-11-03-fleet-credit-economics-markup.md
 */
const DEFAULT_CREDIT_COGS_MARKUP = 2;

/**
 * Convert real model spend (US cents) into billable credits, where 1 credit is
 * a retail unit worth {@link CENTS_PER_CREDIT} US cent(s), so at a 1.0 markup
 * cost cents and credits coincide. Rounded up so any nonzero cost
 * charges at least one credit. The markup (default 2.0) carries gross margin, so
 * the included allowance is not sold at cost.
 *
 * This is the one fleet definition of the cost-to-credit conversion; product
 * services should call it rather than hand-rolling `ceil(costCents * markup)`.
 * The spend-safety breaker (where a product has one) still tracks REAL cents, so
 * the absolute money ceiling is independent of the markup.
 *
 * @param costCents - Real model spend for the operation, in US cents
 * @param markup - Cost-to-credit markup; defaults to DEFAULT_CREDIT_COGS_MARKUP
 * @returns Billable credits (a non-negative integer)
 */
const creditsFromCostCents = (
  costCents: number,
  markup: number = DEFAULT_CREDIT_COGS_MARKUP,
): number => {
  if (!(costCents > 0) || !(markup > 0)) return 0;
  return Math.ceil((costCents * markup) / CENTS_PER_CREDIT);
};

export {
  CENTS_PER_CREDIT,
  DEFAULT_CREDIT_COGS_MARKUP,
  creditsFromCostCents,
  isWithinLimit,
  tierFromEntitlements,
};
