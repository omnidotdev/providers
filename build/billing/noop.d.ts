import type { AccountCredit, BillingProvider, ChargeReversalResult, CheckoutParams, CheckoutWithWorkspaceParams, CheckoutWithWorkspaceResponse, CreditAddResult, CreditAddType, CreditBalance, CreditCheck, CreditDeductResult, CreditWriteOptions, EntitlementValue, EntitlementsResponse, EntitlementsResult, PortalFlow, Price, Subscription } from "./interface";
type NoopBillingProviderConfig = {};
/**
 * No-op billing provider for self-hosted, dev, and testing.
 * Returns null for queries (consumers fall back to free-tier defaults).
 * Throws on write operations (checkout, portal, cancel).
 */
declare class NoopBillingProvider implements BillingProvider {
    getEntitlements(_entityType: string, _entityId: string, _productId?: string, _accessToken?: string): Promise<EntitlementsResponse | null>;
    getEntitlementsResult(_entityType: string, _entityId: string, _productId?: string, _accessToken?: string): Promise<EntitlementsResult>;
    checkEntitlement(_entityType: string, _entityId: string, _productId: string, _featureKey: string, _accessToken?: string): Promise<EntitlementValue>;
    getPrices(_appName: string): Promise<Price[]>;
    createCheckoutSession(_params: CheckoutParams): Promise<string>;
    createCheckoutWithWorkspace(_params: CheckoutWithWorkspaceParams): Promise<CheckoutWithWorkspaceResponse>;
    getSubscription(_entityType: string, _entityId: string, _accessToken: string): Promise<Subscription | null>;
    listSubscriptions(_entityType: string, _entityId: string, _accessToken: string): Promise<Subscription[]>;
    getBillingPortalUrl(_entityType: string, _entityId: string, _productId: string, _returnUrl: string, _accessToken: string, _flow?: PortalFlow): Promise<string>;
    cancelSubscription(_entityType: string, _entityId: string, _accessToken: string): Promise<string>;
    renewSubscription(_entityType: string, _entityId: string, _accessToken: string): Promise<void>;
    getCreditBalance(_entityType: string, _entityId: string): Promise<CreditBalance | null>;
    getAccountCredit(_entityType: string, _entityId: string, _accessToken: string): Promise<AccountCredit | null>;
    checkCredits(_entityType: string, _entityId: string, _amount: number): Promise<CreditCheck>;
    deductCredits(_entityType: string, _entityId: string, _amount: number, _options?: CreditWriteOptions): Promise<CreditDeductResult>;
    addCredits(_entityType: string, _entityId: string, _amount: number, _type: CreditAddType, _options?: CreditWriteOptions): Promise<CreditAddResult | null>;
    reverseCharge(_entityType: string, _entityId: string, _chargeId: string): Promise<ChargeReversalResult>;
    invalidateCache(_entityType: string, _entityId: string): number;
    clearCache(): void;
    healthCheck(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    close(): Promise<void>;
}
export type { NoopBillingProviderConfig };
export { NoopBillingProvider };
