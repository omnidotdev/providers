/**
 * An entitlement value as the billing service sends it: raw JSON. Limits and
 * flags arrive as numbers (`-1` unlimited, `1` on), the `tier` key as a
 * string, so read a value by its type rather than assuming a string
 */
type EntitlementValue = string | number | boolean | null;
/** Entitlement from billing service */
type Entitlement = {
    id: string;
    productId: string;
    featureKey: string;
    value: EntitlementValue;
    source: string;
    validFrom: string;
    validUntil: string | null;
};
/** Entitlements response from billing service */
type EntitlementsResponse = {
    billingAccountId: string;
    entityType: string;
    entityId: string;
    entitlementVersion: number;
    entitlements: Entitlement[];
};
/**
 * Result type for entitlements fetch.
 * Distinguishes between "service unavailable" and "no entitlements found".
 */
type EntitlementsResult = {
    status: "success";
    data: EntitlementsResponse;
} | {
    status: "not_found";
} | {
    status: "unavailable";
    error: string;
};
/** Subscription details */
type Subscription = {
    id: string;
    status: string;
    cancelAt: number | null;
    currentPeriodEnd: number;
    priceId: string;
    product: {
        id: string;
        name: string;
        description: string | null;
        marketing_features: Array<{
            name: string;
        }>;
    } | null;
};
/**
 * Optional billing portal deep-link flow.
 * Opens the portal directly on an update or cancel flow for a subscription.
 */
type PortalFlow = {
    type: "subscription_update" | "subscription_cancel";
    subscriptionId: string;
};
/** Product information */
type Product = {
    id: string;
    name: string;
    description: string | null;
    marketing_features: Array<{
        name: string;
    }>;
};
/** Recurring billing details */
type Recurring = {
    interval: "day" | "week" | "month" | "year";
    interval_count: number;
    meter?: string | null;
    trial_period_days?: number | null;
    usage_type?: "licensed" | "metered";
};
/** Price with expanded product */
type Price = {
    id: string;
    active: boolean;
    currency: string;
    unit_amount: number | null;
    recurring: Recurring | null;
    product: Product;
    metadata: Record<string, string>;
};
/** Checkout session parameters */
type CheckoutParams = {
    /**
     * The signed-in user's access token. Aether only checks out for that user,
     * so `metadata.externalId` must be their id
     */
    accessToken: string;
    priceId: string;
    successUrl: string;
    customerEmail: string;
    customerName?: string;
    customerId?: string;
    metadata?: Record<string, string>;
    bundleSlug?: string;
    /**
     * Ignored by Aether: a trial's length always comes from the product's
     * catalog tier, and any value sent here is discarded. Kept so existing
     * callers still type-check
     */
    trialPeriodDays?: number;
};
/**
 * Checkout with workspace parameters.
 * Either workspaceId (upgrade existing) or createWorkspace (new) must be provided.
 */
type CheckoutWithWorkspaceParams = {
    appId: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    bundleSlug?: string;
    accessToken: string;
    /** Quantity for line items */
    quantity?: number;
    /**
     * Ignored by Aether: a trial's length always comes from the product's
     * catalog tier, and any value sent here is discarded. Kept so existing
     * callers still type-check
     */
    trialPeriodDays?: number;
    /** Upgrade existing workspace */
    workspaceId?: string;
    /** Create new workspace */
    createWorkspace?: {
        name: string;
        slug?: string;
    };
};
/** Checkout with workspace response */
type CheckoutWithWorkspaceResponse = {
    checkoutUrl: string;
    workspaceSlug: string;
    organizationId: string;
};
/** An entity's spendable credit balance (one shared pool per billing account). */
type CreditBalance = {
    billingAccountId: string;
    balance: number;
};
/**
 * Account credit on a workspace's Stripe customer: the balance Stripe applies
 * to the next invoice. Not to be confused with prepaid Omni credits
 * ({@link CreditBalance}), which fund AI usage. Amounts are in the currency's
 * minor unit (cents for USD)
 */
type AccountCredit = {
    /** Stripe's raw customer balance: negative is credit, positive is owed */
    balance: number;
    /** Credit applied to the next invoice, never negative */
    credit: number;
    /** Amount owed added to the next invoice, never negative */
    due: number;
    /** ISO currency code, lowercase */
    currency: string;
};
/** Whether a balance covers a requested amount. */
type CreditCheck = {
    sufficient: boolean;
    balance: number;
};
/** Credit types a caller may add (system flows own `debit`/`expiration`). */
type CreditAddType = "purchase" | "grant" | "refund" | "adjustment";
/** Optional metadata on a credit write. `idempotencyKey` dedupes a retried write. */
type CreditWriteOptions = {
    description?: string;
    idempotencyKey?: string;
    referenceType?: string;
    referenceId?: string;
    metadata?: Record<string, unknown>;
};
/**
 * Result of a credit deduction. Fail-closed: only `success` means the spend was
 * recorded. `insufficient` is the balance-too-low case (Aether's 402), and
 * `unavailable` is a transport/service error, which a caller must treat as "do
 * not allow the spend" rather than conflate with success.
 */
type CreditDeductResult = {
    status: "success";
    balance: number;
    transactionId?: string;
} | {
    status: "insufficient";
    balance: number;
} | {
    status: "unavailable";
    error: string;
};
/** Result of adding credit. `duplicate` is true when the idempotency key replayed. */
type CreditAddResult = {
    balance: number;
    transactionId: string;
    duplicate: boolean;
};
/**
 * Result of reversing a charge:
 * - `reversed`: the charge was refunded (`duplicate` when an earlier call
 *   already reversed it, so nothing more was refunded)
 * - `not_found`: no such charge on this entity for this product
 * - `unavailable`: a transport or service error; the charge stands, so a
 *   caller may retry with the same id
 */
type ChargeReversalResult = {
    status: "reversed";
    amount: number;
    balance: number;
    duplicate: boolean;
} | {
    status: "not_found";
} | {
    status: "unavailable";
    error: string;
};
/**
 * Billing provider interface.
 * Implementations check feature access and limits.
 */
interface BillingProvider {
    /**
     * Get all entitlements for an entity. Authenticated with the service key;
     * `accessToken` is accepted for compatibility and never sent.
     */
    getEntitlements(entityType: string, entityId: string, productId?: string, accessToken?: string): Promise<EntitlementsResponse | null>;
    /**
     * Get all entitlements for an entity, distinguishing a no-account (`not_found`)
     * from an Aether error (`unavailable`). Use this when the caller must fail
     * closed safely: a `null` from {@link getEntitlements} conflates the two.
     */
    getEntitlementsResult(entityType: string, entityId: string, productId?: string, accessToken?: string): Promise<EntitlementsResult>;
    /**
     * Check if an entity has a specific entitlement.
     * @returns The entitlement value or null if not found
     */
    checkEntitlement(entityType: string, entityId: string, productId: string, featureKey: string, accessToken?: string): Promise<EntitlementValue>;
    /** Get available prices for an app */
    getPrices(appName: string): Promise<Price[]>;
    /**
     * Create a checkout session for a new subscription.
     * @deprecated Use createCheckoutWithWorkspace for new implementations
     */
    createCheckoutSession(params: CheckoutParams): Promise<string>;
    /**
     * Create a checkout session with workspace creation/selection.
     * Routes through Aether for orchestration.
     *
     * This and the other calls taking a user `accessToken` (subscription lookup,
     * billing portal, cancel, renew) act for the signed-in user. Configure the
     * provider's `serviceApiKey`: the user's token is minted for the product, not
     * Aether, so Aether only accepts it alongside the product's service key, and
     * only an owner/admin of the workspace may buy or manage its billing.
     */
    createCheckoutWithWorkspace(params: CheckoutWithWorkspaceParams): Promise<CheckoutWithWorkspaceResponse>;
    /** Get subscription details for an entity */
    getSubscription(entityType: string, entityId: string, accessToken: string): Promise<Subscription | null>;
    /** List active subscriptions for an entity */
    listSubscriptions(entityType: string, entityId: string, accessToken: string): Promise<Subscription[]>;
    /**
     * Get billing portal URL for an entity.
     * Pass `flow` to deep-link straight into an update/cancel flow.
     */
    getBillingPortalUrl(entityType: string, entityId: string, productId: string, returnUrl: string, accessToken: string, flow?: PortalFlow): Promise<string>;
    /** Cancel a subscription */
    cancelSubscription(entityType: string, entityId: string, accessToken: string): Promise<string>;
    /** Renew a subscription (remove scheduled cancellation) */
    renewSubscription(entityType: string, entityId: string, accessToken: string): Promise<void>;
    /**
     * Get an entity's spendable credit balance (one account-level pool, shared
     * across products). Returns null when no billing account or on error.
     */
    getCreditBalance(entityType: string, entityId: string): Promise<CreditBalance | null>;
    /**
     * Get a workspace's account credit (its Stripe customer balance, applied to
     * the next invoice) for the signed-in user, who must own or administer the
     * workspace. Returns null when it cannot be read (no access, or an error),
     * so a product's billing page simply shows nothing
     */
    getAccountCredit(entityType: string, entityId: string, accessToken: string): Promise<AccountCredit | null>;
    /** Check whether an entity's balance covers `amount`. Fails closed on error. */
    checkCredits(entityType: string, entityId: string, amount: number): Promise<CreditCheck>;
    /**
     * Deduct credit from an entity's balance (atomic, fail-closed). Pass an
     * `idempotencyKey` so a retried deduct is not double-charged. See
     * {@link CreditDeductResult}: only `success` means the spend was recorded.
     */
    deductCredits(entityType: string, entityId: string, amount: number, options?: CreditWriteOptions): Promise<CreditDeductResult>;
    /** Add credit to an entity's balance (purchase/grant/refund/adjustment). */
    addCredits(entityType: string, entityId: string, amount: number, type: CreditAddType, options?: CreditWriteOptions): Promise<CreditAddResult | null>;
    /**
     * Refund a charge in full: the debit the AI gateway settled for a call the
     * product could not use, named by its charge id (the debit's idempotency
     * key, which the gateway returns as `x-synapse-charge-id`). Aether refunds
     * exactly what that debit took, at most once, and only a debit made for this
     * product on this entity
     */
    reverseCharge?(entityType: string, entityId: string, chargeId: string, options?: {
        reason?: string;
    }): Promise<ChargeReversalResult>;
    /**
     * Invalidate cached entitlements for an entity.
     * @returns How many live cached entries were removed. Providers before this
     * returned a count return nothing, so callers treat `undefined` as unknown.
     */
    invalidateCache?(entityType: string, entityId: string): number | undefined;
    /** Clear all cached entitlements */
    clearCache?(): void;
    /** Health check for the provider */
    healthCheck?(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    /** Close the provider connection (if stateful) */
    close?(): Promise<void>;
}
export type { AccountCredit, BillingProvider, ChargeReversalResult, CheckoutParams, CheckoutWithWorkspaceParams, CheckoutWithWorkspaceResponse, CreditAddResult, CreditAddType, CreditBalance, CreditCheck, CreditDeductResult, CreditWriteOptions, Entitlement, EntitlementValue, EntitlementsResponse, EntitlementsResult, PortalFlow, Price, Product, Recurring, Subscription, };
