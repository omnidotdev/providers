import type {
  AccountCredit,
  BillingProvider,
  ChargeReversalResult,
  CheckoutParams,
  CheckoutWithWorkspaceParams,
  CheckoutWithWorkspaceResponse,
  CreditAddResult,
  CreditAddType,
  CreditBalance,
  CreditCheck,
  CreditDeductResult,
  CreditWriteOptions,
  EntitlementValue,
  EntitlementsResponse,
  EntitlementsResult,
  PortalFlow,
  Price,
  Subscription,
} from "./interface";

// biome-ignore lint/complexity/noBannedTypes: intentionally empty config
type NoopBillingProviderConfig = {};

/**
 * No-op billing provider for self-hosted, dev, and testing.
 * Returns null for queries (consumers fall back to free-tier defaults).
 * Throws on write operations (checkout, portal, cancel).
 */
class NoopBillingProvider implements BillingProvider {
  async getEntitlements(
    _entityType: string,
    _entityId: string,
    _productId?: string,
    _accessToken?: string,
  ): Promise<EntitlementsResponse | null> {
    return null;
  }

  async getEntitlementsResult(
    _entityType: string,
    _entityId: string,
    _productId?: string,
    _accessToken?: string,
  ): Promise<EntitlementsResult> {
    // No billing configured: treat as a legitimate no-account (free tier),
    // never as an outage, so a self-hosted/dev deploy never fails closed
    return { status: "not_found" };
  }

  async checkEntitlement(
    _entityType: string,
    _entityId: string,
    _productId: string,
    _featureKey: string,
    _accessToken?: string,
  ): Promise<EntitlementValue> {
    return null;
  }

  async getPrices(_appName: string): Promise<Price[]> {
    return [];
  }

  async createCheckoutSession(_params: CheckoutParams): Promise<string> {
    throw new Error("Billing is not configured");
  }

  async createCheckoutWithWorkspace(
    _params: CheckoutWithWorkspaceParams,
  ): Promise<CheckoutWithWorkspaceResponse> {
    throw new Error("Billing is not configured");
  }

  async getSubscription(
    _entityType: string,
    _entityId: string,
    _accessToken: string,
  ): Promise<Subscription | null> {
    return null;
  }

  async listSubscriptions(
    _entityType: string,
    _entityId: string,
    _accessToken: string,
  ): Promise<Subscription[]> {
    return [];
  }

  async getBillingPortalUrl(
    _entityType: string,
    _entityId: string,
    _productId: string,
    _returnUrl: string,
    _accessToken: string,
    _flow?: PortalFlow,
  ): Promise<string> {
    throw new Error("Billing is not configured");
  }

  async cancelSubscription(
    _entityType: string,
    _entityId: string,
    _accessToken: string,
  ): Promise<string> {
    throw new Error("Billing is not configured");
  }

  async renewSubscription(
    _entityType: string,
    _entityId: string,
    _accessToken: string,
  ): Promise<void> {}

  async getCreditBalance(
    _entityType: string,
    _entityId: string,
  ): Promise<CreditBalance | null> {
    return null;
  }

  async getAccountCredit(
    _entityType: string,
    _entityId: string,
    _accessToken: string,
  ): Promise<AccountCredit | null> {
    return null;
  }

  async checkCredits(
    _entityType: string,
    _entityId: string,
    _amount: number,
  ): Promise<CreditCheck> {
    // No billing configured: no spendable credit, so fail closed
    return { sufficient: false, balance: 0 };
  }

  async deductCredits(
    _entityType: string,
    _entityId: string,
    _amount: number,
    _options?: CreditWriteOptions,
  ): Promise<CreditDeductResult> {
    return { status: "unavailable", error: "Billing is not configured" };
  }

  async addCredits(
    _entityType: string,
    _entityId: string,
    _amount: number,
    _type: CreditAddType,
    _options?: CreditWriteOptions,
  ): Promise<CreditAddResult | null> {
    return null;
  }

  async reverseCharge(
    _entityType: string,
    _entityId: string,
    _chargeId: string,
  ): Promise<ChargeReversalResult> {
    return { status: "unavailable", error: "Billing is not configured" };
  }

  invalidateCache(_entityType: string, _entityId: string): number {
    return 0;
  }

  clearCache(): void {}

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    return { healthy: true, message: "noop" };
  }

  async close(): Promise<void> {}
}

export type { NoopBillingProviderConfig };
export { NoopBillingProvider };
