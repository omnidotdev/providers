import type { EntitlementsResponse } from "./interface";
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
declare const tierFromEntitlements: <Tier extends string>(entitlements: EntitlementsResponse | null | undefined, { tiers, fallback, productId, }: {
    tiers: readonly Tier[];
    fallback: Tier;
    productId?: string;
}) => Tier;
declare const isWithinLimit: (entitlements: EntitlementsResponse | null, featureKey: string, currentCount: number, defaultLimits?: Record<string, Record<string, number>>) => boolean;
/**
 * Retail US cents per credit: the one fleet definition of the credit unit.
 * 1 credit = $0.01 of retail (post-markup) spend, everywhere a credit is shown
 * or estimated. Every cents/USD/credit conversion in this package derives from
 * it. See plans/2026-11-12-fleet-ai-billing-ecosystem-design.md
 */
declare const CENTS_PER_CREDIT = 1;
/**
 * Default markup from real model spend to billable credits, shared across the
 * fleet. A credit is a retail unit, not raw cost: 2.0 yields ~50% gross margin
 * over model spend (the standard 1.3-3x range for resold inference). Products
 * meter AI usage against this; a live product mid-transition can pass a lower
 * markup until it grandfathers existing subscribers. See
 * plans/2026-11-03-fleet-credit-economics-markup.md
 */
declare const DEFAULT_CREDIT_COGS_MARKUP = 2;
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
declare const creditsFromCostCents: (costCents: number, markup?: number) => number;
export { CENTS_PER_CREDIT, DEFAULT_CREDIT_COGS_MARKUP, creditsFromCostCents, isWithinLimit, tierFromEntitlements, };
