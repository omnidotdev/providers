import { AetherBillingProvider } from "./aether";
import { NoopBillingProvider } from "./noop";

import type { AetherBillingProviderConfig } from "./aether";
import type { BillingProvider } from "./interface";
import type { NoopBillingProviderConfig } from "./noop";

/**
 * Discriminated union config for `createBillingProvider`.
 * Defaults to noop when `provider` is omitted.
 */
type BillingProviderConfig =
  | ({ provider: "aether" } & AetherBillingProviderConfig)
  | ({ provider: "noop" } & NoopBillingProviderConfig)
  | NoopBillingProviderConfig;

/**
 * Create a billing provider.
 * @param config - Provider configuration (discriminated by `provider` field)
 * @returns Configured billing provider instance. When the Aether variant is
 *   missing `baseUrl` or `appId`, logs a warning and returns the noop provider,
 *   which falls back to the free tier and never grants paid entitlements
 */
const createBillingProvider = (
  config: BillingProviderConfig,
): BillingProvider => {
  if (!("provider" in config) || config.provider === "noop") {
    return new NoopBillingProvider();
  }

  if (config.provider === "aether") {
    if (!config.baseUrl || !config.appId) {
      console.warn(
        `Aether ${config.baseUrl ? "appId" : "baseUrl"} not set, billing disabled (free tier fallback)`,
      );
      return new NoopBillingProvider();
    }
    return new AetherBillingProvider({
      ...config,
      baseUrl: config.baseUrl,
      appId: config.appId,
    });
  }

  // Exhaustive check
  const _exhaustive: never = config;
  throw new Error(`Unknown billing provider: ${_exhaustive}`);
};

export { accountCreditDisplay, formatMinorAmount } from "./accountCredit";
export { AetherBillingProvider } from "./aether";
export {
  createEntitlementCapResolver,
  createStaticCapResolver,
} from "./capResolver";
export {
  CREDITS_PER_USD,
  creditsFromBalanceUsd,
  creditsFromChargeUsd,
  formatCredits,
  usdFromCredits,
} from "./creditDisplay";
export {
  CENTS_PER_CREDIT,
  DEFAULT_CREDIT_COGS_MARKUP,
  creditsFromCostCents,
  isWithinLimit,
  tierFromEntitlements,
} from "./helpers";
export { NoopBillingProvider } from "./noop";
export {
  BILLING_WRITE_FAILED_EVENT,
  isPermissionError,
  probeWriteScope,
  safePaymentWrite,
} from "./safePaymentWrite";
export { createSpendBreaker, utcDayKey } from "./spendBreaker";

export type { AccountCreditDisplay } from "./accountCredit";
export type {
  CapResolver,
  EntitlementCapResolverConfig,
} from "./capResolver";
export type {
  AccountCredit,
  BillingProvider,
  ChargeReversalResult,
  CheckoutParams,
  CheckoutWithWorkspaceParams,
  CheckoutWithWorkspaceResponse,
  Entitlement,
  EntitlementValue,
  EntitlementsResponse,
  EntitlementsResult,
  PortalFlow,
  Price,
  Product,
  Recurring,
  Subscription,
} from "./interface";
export type { NoopBillingProviderConfig } from "./noop";
export type {
  AlertEventsProvider,
  SafePaymentWriteOptions,
  ScopeProbeResult,
} from "./safePaymentWrite";
export type { SpendBreaker } from "./spendBreaker";
export type { AetherBillingProviderConfig, BillingProviderConfig };
export { createBillingProvider };
