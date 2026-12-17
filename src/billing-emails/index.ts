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

const BRAND = "#00a3a2";

/** Where billing emails point readers with questions */
const SUPPORT_EMAIL = "support@omni.dev";

/** The Terms of Service, which hold schedules the emails do not repeat */
const TERMS_URL = "https://omni.dev/legal/terms";

/**
 * Canonical display names for catalog products whose name differs from a naive
 * title-case of their id (acronyms, camelCase, dotted, intentional lowercase).
 * Mirrors the omni-api catalog SSOT; anything not listed falls back to
 * title-casing the id.
 */
const PRODUCT_NAME_OVERRIDES: Record<string, string> = {
  myfi: "MyFi",
  odk: "ODK",
  rdk: "RDK",
  zdk: "ZDK",
  gel: "gel",
  "can-opener": "Can-Opener",
  streamcut: "StreamCut",
  timever: "TimeVer",
  retrace: "ReTrace",
  resense: "ReSense",
  "omni-api": "Omni API",
  "omni-cli": "Omni CLI",
  "hidra-gatekeeper": "HIDRA Gatekeeper",
  "hidra-warden": "HIDRA Warden",
  "life-json": "life.json",
  "persona-json": "persona.json",
};

/**
 * Human-readable product name from an app id, normalized across the catalog:
 * `fractal` -> `Fractal`, `see-less` -> `See Less`, `myfi` -> `MyFi`. Returns
 * undefined for a missing id (templates then degrade to a generic label).
 */
export function productNameFromAppId(appId?: string): string | undefined {
  if (!appId) return undefined;
  const key = appId.toLowerCase();
  if (PRODUCT_NAME_OVERRIDES[key]) return PRODUCT_NAME_OVERRIDES[key];
  return key
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Wrap body content in a minimal branded shell. The footer always says how to
 * reach support. When a billing-management URL is known it also links to it;
 * otherwise that line is left out rather than telling the reader to visit a
 * page the email cannot link to.
 */
const layout = (
  heading: string,
  bodyHtml: string,
  manageBillingUrl?: string,
  supportEmail: string = SUPPORT_EMAIL,
): string => {
  const billing = manageBillingUrl
    ? `
  <p style="font-size:12px;color:#9ca3af;text-align:center">
    Manage your billing any time from <a href="${manageBillingUrl}" style="color:${BRAND}">your billing settings</a>.
  </p>`
    : "";
  return `
<div style="font-family:Assistant,Verdana,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#374151">
  <h1 style="font-size:22px;font-weight:400;text-align:center;margin:24px 0">${heading}</h1>
  ${bodyHtml}
  <hr style="border:none;border-top:1px solid #eaeaea;margin:24px 0" />${billing}
  <p style="font-size:12px;color:#9ca3af;text-align:center">
    Questions? Email <a href="mailto:${supportEmail}" style="color:${BRAND}">${supportEmail}</a>.
  </p>
</div>`.trim();
};

/** An inline link, or the bare label when there is nowhere to link */
const link = (href: string | undefined, label: string): string =>
  href ? `<a href="${href}" style="color:${BRAND}">${label}</a>` : label;

const cta = (href: string | undefined, label: string): string =>
  href
    ? `
<p style="text-align:center;margin:24px 0">
  <a href="${href}" style="background:${BRAND};color:#fff;border-radius:8px;padding:12px 16px;text-decoration:none;display:inline-block">${label}</a>
</p>`.trim()
    : "";

export interface BillingTemplate {
  subject: string;
  html: string;
  /** Plain-text part: the same copy, with every linked URL written out */
  text: string;
}

const decodeEntities = (value: string): string =>
  value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");

/**
 * Plain text from a template's HTML. Each link becomes "label (url)", or just
 * the address for a mailto link that shows it, so a text-only reader still has
 * every URL the HTML links
 */
export const htmlToText = (html: string): string =>
  decodeEntities(
    html
      .replace(
        /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g,
        (_match, href: string, label: string) => {
          const text = label.replace(/<[^>]+>/g, "").trim();
          return href === `mailto:${text}` ? text : `${text} (${href})`;
        },
      )
      .replace(/<hr[^>]*>|<\/(?:p|h1|div)>/g, "\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");

/** Attach the plain-text part derived from the HTML */
const withText = (
  template: Omit<BillingTemplate, "text">,
): BillingTemplate => ({
  ...template,
  text: htmlToText(template.html),
});

/**
 * Product-qualified subscription label, e.g. "Fractal Pro subscription" or, when
 * neither product nor plan is known, a plain "subscription".
 */
const subscriptionLabel = (productName?: string, planName?: string): string => {
  const qualifier = [productName, planName].filter(Boolean).join(" ");
  return qualifier ? `${qualifier} subscription` : "subscription";
};

/** Sent when an invoice payment fails. */
export const paymentFailedTemplate = (opts?: {
  productName?: string;
  planName?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  return withText({
    subject: `Action required: your ${opts?.productName ? `${opts.productName} ` : ""}payment failed`,
    html: layout(
      "Your payment didn't go through",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      We couldn't process the payment for your most recent ${label} invoice,
      so the plan's paid features are off until a payment goes through.
      ${link(opts?.manageBillingUrl, "Update your payment method")} to turn them
      back on.
    </p>
    ${cta(opts?.manageBillingUrl, "Update payment method")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Payment receipt, sent after a successful charge. Replaces a generic provider
 * receipt so the product is named.
 */
export const paymentReceiptTemplate = (opts?: {
  productName?: string;
  planName?: string;
  amount?: string;
  paidOn?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const forLabel =
    label === "subscription" ? "your subscription" : `your ${label}`;
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  const when = opts?.paidOn ? ` on ${opts.paidOn}` : "";
  return withText({
    subject: `Your ${opts?.productName ? `${opts.productName} ` : ""}payment receipt`,
    html: layout(
      "Thanks for your payment",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      We received your payment${amount} for ${forLabel}${when}. No action is
      needed. This email is your receipt.
    </p>
    ${cta(opts?.manageBillingUrl, "View billing")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Sent ahead of a subscription's automatic renewal, naming the product in the
 * subject.
 */
export const renewalReminderTemplate = (opts?: {
  productName?: string;
  planName?: string;
  renewsOn?: string;
  /**
   * @deprecated Ignored: the email links the plan page instead of quoting a
   * price that the catalog can change
   */
  amount?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const heading =
    label === "subscription"
      ? "Your subscription renews soon"
      : `Your ${label} renews soon`;
  const when = opts?.renewsOn ? ` on ${opts.renewsOn}` : " soon";
  return withText({
    subject: heading,
    html: layout(
      heading,
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label} will renew automatically${when}. No action is needed to
      stay subscribed. ${link(opts?.manageBillingUrl, "Review your plan")} to see
      what it costs, or update your billing details if they have changed.
    </p>
    ${cta(opts?.manageBillingUrl, "Manage billing")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Whether an access end date is still ahead. A date-only value ("2026-12-01")
 * counts as that day's start, so an email sent on the day access ended says it
 * ended. Text that is not a date is taken as still ahead: the caller named an
 * end the template cannot check
 */
const isStillAhead = (when: string): boolean => {
  const at = Date.parse(when);
  return Number.isNaN(at) || at > Date.now();
};

/**
 * Sent when a subscription is canceled, either ahead of its end or once it has
 * ended. With an `accessEndsAt` still ahead it says access lasts until then;
 * with one already past, or none, it says the plan has ended. Deliberately
 * carries NO resubscribe CTA. A billing URL only links the footer, for invoices
 * and payment methods.
 */
export const subscriptionCanceledTemplate = (opts?: {
  productName?: string;
  planName?: string;
  /** When access ends, formatted for reading, e.g. "2026-12-01" */
  accessEndsAt?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const ending =
    opts?.accessEndsAt && isStillAhead(opts.accessEndsAt)
      ? `. You keep access until ${opts.accessEndsAt}`
      : ", and the plan has ended";
  const heading =
    label === "subscription"
      ? "Your subscription was canceled"
      : `Your ${label} was canceled`;
  return withText({
    subject: heading,
    html: layout(
      heading,
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label} has been canceled${ending}.
    </p>`,
      opts?.manageBillingUrl,
    ),
  });
};

/** Sent as usage approaches the monthly hard spending cap. */
export const spendWarningTemplate = (opts?: {
  productName?: string;
  percentUsed?: number;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const usedPhrase =
    opts?.percentUsed != null ? `used ${opts.percentUsed}% of` : "used most of";
  return withText({
    subject: `Heads up: approaching your ${product}spending limit`,
    html: layout(
      "You're approaching your spending limit",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      You've ${usedPhrase} your monthly ${product}spending limit. Once you reach it,
      metered usage is paused until the next billing period or you raise the limit.
    </p>
    ${cta(opts?.manageBillingUrl, "Review spending limit")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/** Sent when the user-configured soft spending threshold is crossed. */
export const softLimitReachedTemplate = (opts?: {
  productName?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `You've reached your ${product}spending alert threshold`,
    html: layout(
      "You've reached your spending alert threshold",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}usage has crossed the spending alert threshold you set. This is
      an alert only, your services keep running. You can review or adjust it any time.
    </p>
    ${cta(opts?.manageBillingUrl, "Review spending limit")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/** Sent when the monthly hard spending cap is reached and metered usage paused. */
export const spendLimitReachedTemplate = (opts?: {
  productName?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}spending limit was reached`,
    html: layout(
      "Your spending limit was reached",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}usage reached your monthly spending limit, so metered services
      have been paused to prevent further charges. Raise your limit to resume them.
    </p>
    ${cta(opts?.manageBillingUrl, "Raise spending limit")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Sent when a free account's included credits are used up and its metered
 * services are paused. They resume when the next period starts, or right away
 * once a paid plan's invoice is paid.
 */
export const creditsExhaustedTemplate = (opts?: {
  productName?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}credits are used up`,
    html: layout(
      "Your credits are used up",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used all of your included ${product}credits for this period, so
      metered services have been paused. They resume when your next period
      starts, or right away when you choose a paid plan.
    </p>
    ${cta(opts?.manageBillingUrl, "Choose a plan")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Sent when a no-card trial ends and the subscription is paused. Says the paid
 * features are off until a card is added, and that a workspace left without a
 * plan may be deleted later, after warning emails. How long it is kept lives in
 * the Terms, never in the email, so the two cannot drift apart
 */
export const trialPausedTemplate = (opts?: {
  productName?: string;
  /**
   * @deprecated Ignored: how long a paused workspace is kept lives in the
   * Terms, so the email does not state it
   */
  graceDays?: number;
  manageBillingUrl?: string;
  /** Terms page describing what happens to a workspace with no plan */
  termsUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}trial ended, add a card to resume`,
    html: layout(
      "Your free trial ended",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}trial has ended, so its paid features are off until you add
      a card. Adding a card resumes your plan.
    </p>
    ${cta(opts?.manageBillingUrl, "Add a card to resume")}
    <p style="font-size:14px;line-height:24px;text-align:center">
      If you don't ${link(opts?.manageBillingUrl, "choose a plan")}, your
      workspace may be deleted later. You will get warning emails before that
      happens. The ${link(opts?.termsUrl ?? TERMS_URL, "Terms of Service")} explain
      how this works.
    </p>`,
      opts?.manageBillingUrl,
    ),
  });
};

/** Sent ahead of a trial ending. */
export const trialEndingTemplate = (opts?: {
  productName?: string;
  planName?: string;
  trialEnd?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  return withText({
    subject: `Your ${opts?.productName ? `${opts.productName} ` : ""}free trial is ending soon`,
    html: layout(
      "Your free trial is ending soon",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label === "subscription" ? "free trial" : `${label} trial`}${opts?.trialEnd ? ` ends on ${opts.trialEnd}` : " is ending soon"}.
      Add or confirm a payment method to keep your subscription active.
    </p>
    ${cta(opts?.manageBillingUrl, "Confirm payment method")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Sent when a metered-usage overage charge fails (the invoice for
 * beyond-plan usage could not be collected). Action-required, like a failed
 * subscription payment: without a working payment method the metered services
 * are at risk of being paused.
 */
export const overageChargeFailedTemplate = (opts?: {
  productName?: string;
  amount?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  return withText({
    subject: `Action required: your ${product}usage charge failed`,
    html: layout(
      "We couldn't charge for your usage",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      We were unable to collect the charge${amount} for your recent ${product}usage
      beyond your plan. To avoid your metered services being paused, please update
      your payment method.
    </p>
    ${cta(opts?.manageBillingUrl, "Update payment method")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * Receipt for a one-time credit purchase (a top-up, not a subscription charge).
 * Confirms the credits were added; deliberately a receipt, not action-required.
 */
export const creditPurchaseReceiptTemplate = (opts?: {
  productName?: string;
  amount?: string;
  credits?: string;
  paidOn?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  const credits = opts?.credits ? ` (${opts.credits})` : "";
  const when = opts?.paidOn ? ` on ${opts.paidOn}` : "";
  return withText({
    subject: `Your ${product}credit purchase receipt`,
    html: layout(
      "Thanks for your purchase",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      We received your payment${amount}${when} and added the ${product}credits${credits}
      to your account. No action is needed. This email is your receipt.
    </p>
    ${cta(opts?.manageBillingUrl, "View billing")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/** Format a credit count for display, e.g. 1234 -> "1,234 credits" */
const creditCount = (credits: number): string => {
  const whole = Math.max(0, Math.floor(credits));
  return `${whole.toLocaleString("en-US")} ${whole === 1 ? "credit" : "credits"}`;
};

/**
 * Sent once when the prepaid credit balance (shared across every Omni product,
 * 1 credit = $0.01) drops below its low-balance threshold, and again only after
 * a top-up lifts it back above. At zero or below it says the credits ran out.
 * Links to buying credits.
 */
export const creditBalanceLowTemplate = (opts?: {
  /** Remaining credits (the balance in USD x 100) */
  balanceCredits?: number;
  /** Where to buy credits (the account hub's credits view) */
  buyCreditsUrl?: string;
  manageBillingUrl?: string;
}): BillingTemplate => {
  const balance = opts?.balanceCredits;
  const empty = balance != null && balance <= 0;

  if (empty) {
    return withText({
      subject: "You're out of Omni credits",
      html: layout(
        "You're out of credits",
        `<p style="font-size:14px;line-height:24px;text-align:center">
      Your credit balance has run out, so AI features that use credits are paused
      across your Omni products. Buy credits to resume them.
    </p>
    ${cta(opts?.buyCreditsUrl, "Buy credits")}`,
        opts?.manageBillingUrl,
      ),
    });
  }

  const remaining =
    balance != null
      ? `Your credit balance is down to ${creditCount(balance)}.`
      : "Your credit balance is running low.";
  return withText({
    subject: "Your Omni credits are running low",
    html: layout(
      "Your credits are running low",
      `<p style="font-size:14px;line-height:24px;text-align:center">
      ${remaining} Credits pay for AI features across your Omni products, and
      those features pause when the balance reaches zero. Top up now to keep them
      running.
    </p>
    ${cta(opts?.buyCreditsUrl, "Buy credits")}`,
      opts?.manageBillingUrl,
    ),
  });
};

/**
 * What a plan's included monthly allowance covers: `ai` is included AI usage,
 * `requests` and `emails` are included API requests and sent emails
 */
export type IncludedAllowanceKind = "ai" | "requests" | "emails" | "bandwidth";

const ALLOWANCE_LABELS: Record<IncludedAllowanceKind, string> = {
  ai: "AI usage",
  requests: "requests",
  emails: "emails",
  bandwidth: "bandwidth",
};

/** What stops when an allowance with no overage runs out */
const allowancePause = (
  kind: IncludedAllowanceKind,
  productName?: string,
): string => {
  const inProduct = productName ? ` in ${productName}` : "";
  switch (kind) {
    case "ai":
      return `AI features${inProduct} pause`;
    case "requests":
      return `new requests${productName ? ` to ${productName}` : ""} are refused`;
    case "emails":
      return `sending${productName ? ` from ${productName}` : ""} pauses`;
    case "bandwidth":
      return `your ${productName ? `${productName} ` : ""}services pause`;
  }
};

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

/** Plain copy for what happens at (or after) the allowance, per plan type */
const allowanceOutcome = (
  opts: AllowanceAlertOptions,
  exhausted: boolean,
): string => {
  const resets = opts.resetsOn ? ` on ${opts.resetsOn}` : "";
  if (opts.inTrial) {
    return `${exhausted ? "From now on" : "Once it runs out"}, usage past the allowance is not billed during your trial, but it counts toward your spending limit and pauses when the limit is reached. Upgrade your plan for a larger allowance.`;
  }
  if (opts.billsOverage) {
    // True with or without a hard limit on the account: overage bills either
    // way, and only an account with a limit pauses at it
    return `${exhausted ? "From now on" : "Once it runs out"}, usage past the allowance is billed as overage until it resets${resets}. If you have a spending limit, usage pauses when it is reached. Upgrade your plan for a larger allowance, or manage your spending limit.`;
  }
  const pause = allowancePause(opts.allowance, opts.productName);
  return exhausted
    ? `${pause.charAt(0).toUpperCase()}${pause.slice(1)} until it resets${resets}. Upgrade your plan for a larger allowance to keep going now.`
    : `When it runs out, ${pause} until it resets${resets}. Upgrade your plan for a larger allowance to avoid the interruption.`;
};

/**
 * Sent as usage nears a plan's included monthly allowance (AI usage, requests,
 * emails, or bandwidth), saying what happens when it runs out and how to upgrade.
 */
export const allowanceWarningTemplate = (
  opts: AllowanceAlertOptions & { percentUsed?: number },
): BillingTemplate => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const label = ALLOWANCE_LABELS[opts.allowance];
  const used = opts.percentUsed != null ? `${opts.percentUsed}% of` : "most of";
  return withText({
    subject: `You've used ${used} your included ${product}${label}`,
    html: layout(
      `You're close to your included ${label}`,
      `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used ${used} the ${label} included in your ${product}plan this
      period. ${allowanceOutcome(opts, false)}
    </p>
    ${cta(opts.manageBillingUrl, opts.billsOverage || opts.inTrial ? "Review plan" : "Upgrade plan")}`,
      opts.manageBillingUrl,
    ),
  });
};

/**
 * Sent when a plan's included monthly allowance (AI usage, requests,
 * emails, or bandwidth) is fully used, saying what changed and how to upgrade.
 */
export const allowanceExhaustedTemplate = (
  opts: AllowanceAlertOptions,
): BillingTemplate => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const label = ALLOWANCE_LABELS[opts.allowance];
  return withText({
    subject: `You've used all of your included ${product}${label}`,
    html: layout(
      `You've used all of your included ${label}`,
      `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used all of the ${label} included in your ${product}plan this
      period. ${allowanceOutcome(opts, true)}
    </p>
    ${cta(opts.manageBillingUrl, opts.billsOverage || opts.inTrial ? "Review plan" : "Upgrade plan")}`,
      opts.manageBillingUrl,
    ),
  });
};

/** Escape text a customer controls (a workspace name) before it goes in HTML */
const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** A link button in a billing email */
export interface EmailAction {
  href: string;
  label: string;
}

/** Outlined companion to `cta`, for the second choice next to a primary one */
const secondaryCta = (action: EmailAction | undefined): string =>
  action
    ? `
<p style="text-align:center;margin:-12px 0 24px">
  <a href="${action.href}" style="color:${BRAND};border:1px solid ${BRAND};border-radius:8px;padding:11px 16px;text-decoration:none;display:inline-block">${action.label}</a>
</p>`.trim()
    : "";

/**
 * Sent ahead of deleting a workspace that was paused for having no paid plan:
 * a week before and the day before. Says when the workspace's apps and data
 * are deleted, how to keep them (choose a plan), how to get a copy first, and
 * how long support can still restore it after deletion. No prices: the plan
 * page shows them.
 */
export const unpaidWorkspaceDeletionTemplate = (opts: {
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
}): BillingTemplate => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const when =
    opts.daysLeft <= 1
      ? "tomorrow"
      : `in ${opts.daysLeft} ${opts.daysLeft === 1 ? "day" : "days"}`;
  const workspace = opts.workspaceName
    ? `The ${escapeHtml(opts.workspaceName)} workspace`
    : "Your workspace";
  const until = opts.deletionDate ? ` until ${opts.deletionDate}` : "";
  const support = opts.supportEmail ?? SUPPORT_EMAIL;
  const before = opts.deletionDate ? ` before ${opts.deletionDate}` : "";
  const restore =
    opts.restoreDays != null
      ? `After deletion, support can still restore it for ${opts.restoreDays} days. After that, its data is gone for good.`
      : "After that, its data is gone for good.";

  return withText({
    subject: `Your ${product}workspace will be deleted ${when}`,
    html: layout(
      `Your workspace will be deleted ${when}`,
      `<p style="font-size:14px;line-height:24px;text-align:center">
      ${workspace} is paused because it has no plan. Its apps and data are kept${until},
      then deleted. Choose a plan before then to bring everything back exactly as
      it was.
    </p>
    ${cta(opts.primaryAction?.href, opts.primaryAction?.label ?? "")}
    ${secondaryCta(opts.secondaryAction)}
    <p style="font-size:14px;line-height:24px;text-align:center">
      Want a copy of your data first? ${opts.selfServeCopy ? `${link(opts.selfServeUrl, opts.selfServeCopy)}, or write to` : "Write to"}
      <a href="mailto:${support}" style="color:${BRAND}">${support}</a>${before}.
      ${restore}
    </p>`,
      opts.manageBillingUrl,
      support,
    ),
  });
};
