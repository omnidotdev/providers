/**
 * Shared billing-email content for the Omni ecosystem: product-name resolution
 * plus branded, product-named notification templates (payment failed, receipt,
 * renewal reminder, trial, spend/credit alerts, canceled). Single source of
 * truth so every product (Aether-routed subscriptions, plus products with their
 * own Stripe integration like Halo/Crystal) renders the same branded emails
 * instead of each reimplementing them.
 *
 * Pure content only: each builder returns a `{ subject, html, text }`, where
 * `text` is the plain-text part derived from the HTML (every link written out
 * with its URL). Delivery is the caller's job (e.g. the notifications provider /
 * Herald).
 */
/**
 * Human-readable product name from an app id, normalized across the catalog:
 * `fractal` -> `Fractal`, `see-less` -> `See Less`, `myfi` -> `MyFi`. Returns
 * undefined for a missing id (templates then degrade to a generic label).
 */
export declare function productNameFromAppId(appId?: string): string | undefined;
export interface BillingTemplate {
    subject: string;
    html: string;
    /** Plain-text part: the same copy, with every linked URL written out */
    text: string;
}
/**
 * Plain text from a template's HTML. Each link becomes "label (url)", or just
 * the address for a mailto link that shows it, so a text-only reader still has
 * every URL the HTML links
 */
export declare const htmlToText: (html: string) => string;
/** Sent when an invoice payment fails. */
export declare const paymentFailedTemplate: (opts?: {
    productName?: string;
    planName?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Payment receipt, sent after a successful charge. Replaces a generic provider
 * receipt so the product is named.
 */
export declare const paymentReceiptTemplate: (opts?: {
    productName?: string;
    planName?: string;
    amount?: string;
    paidOn?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent ahead of a subscription's automatic renewal, naming the product in the
 * subject.
 */
export declare const renewalReminderTemplate: (opts?: {
    productName?: string;
    planName?: string;
    renewsOn?: string;
    /**
     * @deprecated Ignored: the email links the plan page instead of quoting a
     * price that the catalog can change
     */
    amount?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent when a subscription is canceled, either ahead of its end or once it has
 * ended. With an `accessEndsAt` still ahead it says access lasts until then;
 * with one already past, or none, it says the plan has ended. Deliberately
 * carries NO resubscribe CTA. A billing URL only links the footer, for invoices
 * and payment methods.
 */
export declare const subscriptionCanceledTemplate: (opts?: {
    productName?: string;
    planName?: string;
    /** When access ends, formatted for reading, e.g. "2026-12-01" */
    accessEndsAt?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/** Sent as usage approaches the monthly hard spending cap. */
export declare const spendWarningTemplate: (opts?: {
    productName?: string;
    percentUsed?: number;
    manageBillingUrl?: string;
}) => BillingTemplate;
/** Sent when the user-configured soft spending threshold is crossed. */
export declare const softLimitReachedTemplate: (opts?: {
    productName?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/** Sent when the monthly hard spending cap is reached and metered usage paused. */
export declare const spendLimitReachedTemplate: (opts?: {
    productName?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent when a free account's included credits are used up and its metered
 * services are paused. They resume when the next period starts, or right away
 * once a paid plan's invoice is paid.
 */
export declare const creditsExhaustedTemplate: (opts?: {
    productName?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent when a no-card trial ends and the subscription is paused. Says the paid
 * features are off until a card is added, and that a workspace left without a
 * plan may be deleted later, after warning emails. How long it is kept lives in
 * the Terms, never in the email, so the two cannot drift apart
 */
export declare const trialPausedTemplate: (opts?: {
    productName?: string;
    /**
     * @deprecated Ignored: how long a paused workspace is kept lives in the
     * Terms, so the email does not state it
     */
    graceDays?: number;
    manageBillingUrl?: string;
    /** Terms page describing what happens to a workspace with no plan */
    termsUrl?: string;
}) => BillingTemplate;
/** Sent ahead of a trial ending. */
export declare const trialEndingTemplate: (opts?: {
    productName?: string;
    planName?: string;
    trialEnd?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent when a metered-usage overage charge fails (the invoice for
 * beyond-plan usage could not be collected). Action-required, like a failed
 * subscription payment: without a working payment method the metered services
 * are at risk of being paused.
 */
export declare const overageChargeFailedTemplate: (opts?: {
    productName?: string;
    amount?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Receipt for a one-time credit purchase (a top-up, not a subscription charge).
 * Confirms the credits were added; deliberately a receipt, not action-required.
 */
export declare const creditPurchaseReceiptTemplate: (opts?: {
    productName?: string;
    amount?: string;
    credits?: string;
    paidOn?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * Sent once when the prepaid credit balance (shared across every Omni product,
 * 1 credit = $0.01) drops below its low-balance threshold, and again only after
 * a top-up lifts it back above. At zero or below it says the credits ran out.
 * Links to buying credits.
 */
export declare const creditBalanceLowTemplate: (opts?: {
    /** Remaining credits (the balance in USD x 100) */
    balanceCredits?: number;
    /** Where to buy credits (the account hub's credits view) */
    buyCreditsUrl?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
/**
 * What a plan's included monthly allowance covers: `ai` is included AI usage,
 * `requests` and `emails` are included API requests and sent emails
 */
export type IncludedAllowanceKind = "ai" | "requests" | "emails" | "bandwidth";
interface AllowanceAlertOptions {
    productName?: string;
    /** Which included allowance this is */
    allowance: IncludedAllowanceKind;
    /**
     * The plan bills usage past the allowance as overage (stopping at a spending
     * limit, when the account has one) instead of stopping at the allowance
     */
    billsOverage?: boolean;
    /**
     * The workspace is in a trial: usage past the allowance is not billed but
     * still counts toward its spending limit. Takes precedence over billsOverage
     */
    inTrial?: boolean;
    /** When the allowance resets, e.g. "December 1, 2026" */
    resetsOn?: string;
    /** Where to upgrade the plan or review billing */
    manageBillingUrl?: string;
}
/**
 * Sent as usage nears a plan's included monthly allowance (AI usage, requests,
 * emails, or bandwidth), saying what happens when it runs out and how to upgrade.
 */
export declare const allowanceWarningTemplate: (opts: AllowanceAlertOptions & {
    percentUsed?: number;
}) => BillingTemplate;
/**
 * Sent when a plan's included monthly allowance (AI usage, requests,
 * emails, or bandwidth) is fully used, saying what changed and how to upgrade.
 */
export declare const allowanceExhaustedTemplate: (opts: AllowanceAlertOptions) => BillingTemplate;
/** A link button in a billing email */
export interface EmailAction {
    href: string;
    label: string;
}
/**
 * Sent ahead of deleting a workspace that was paused for having no paid plan:
 * a week before and the day before. Says when the workspace's apps and data
 * are deleted, how to keep them (choose a plan), how to get a copy first, and
 * how long support can still restore it after deletion. No prices: the plan
 * page shows them.
 */
export declare const unpaidWorkspaceDeletionTemplate: (opts: {
    productName?: string;
    /** Display name of the workspace; escaped */
    workspaceName?: string;
    /** Whole days until deletion; 1 reads as "tomorrow" */
    daysLeft: number;
    /** When deletion happens, already formatted for reading */
    deletionDate?: string;
    /** How long support can restore the workspace after deletion */
    restoreDays?: number;
    /** The main choice, e.g. adding a card to stay on the paid plan */
    primaryAction?: EmailAction;
    /** The other choice, e.g. switching to a smaller plan */
    secondaryAction?: EmailAction;
    /** Where to ask for a copy of the data */
    supportEmail?: string;
    /**
     * How to get a copy without asking, as a sentence fragment that reads after
     * "Want a copy of your data first?", e.g. "Download your database backups
     * from the Backups tab of each database in the Fractal dashboard"
     */
    selfServeCopy?: string;
    /** Page where the self-serve copy is made; links `selfServeCopy` */
    selfServeUrl?: string;
    manageBillingUrl?: string;
}) => BillingTemplate;
export {};
