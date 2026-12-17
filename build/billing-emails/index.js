// src/billing-emails/index.ts
var BRAND = "#00a3a2";
var SUPPORT_EMAIL = "support@omni.dev";
var TERMS_URL = "https://omni.dev/legal/terms";
var PRODUCT_NAME_OVERRIDES = {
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
  "persona-json": "persona.json"
};
function productNameFromAppId(appId) {
  if (!appId)
    return;
  const key = appId.toLowerCase();
  if (PRODUCT_NAME_OVERRIDES[key])
    return PRODUCT_NAME_OVERRIDES[key];
  return key.split(/[-_\s]+/).filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
var layout = (heading, bodyHtml, manageBillingUrl, supportEmail = SUPPORT_EMAIL) => {
  const billing = manageBillingUrl ? `
  <p style="font-size:12px;color:#9ca3af;text-align:center">
    Manage your billing any time from <a href="${manageBillingUrl}" style="color:${BRAND}">your billing settings</a>.
  </p>` : "";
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
var link = (href, label) => href ? `<a href="${href}" style="color:${BRAND}">${label}</a>` : label;
var cta = (href, label) => href ? `
<p style="text-align:center;margin:24px 0">
  <a href="${href}" style="background:${BRAND};color:#fff;border-radius:8px;padding:12px 16px;text-decoration:none;display:inline-block">${label}</a>
</p>`.trim() : "";
var decodeEntities = (value) => value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
var htmlToText = (html) => decodeEntities(html.replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_match, href, label) => {
  const text = label.replace(/<[^>]+>/g, "").trim();
  return href === `mailto:${text}` ? text : `${text} (${href})`;
}).replace(/<hr[^>]*>|<\/(?:p|h1|div)>/g, `

`).replace(/<[^>]+>/g, "")).split(/\n\s*\n/).map((block) => block.replace(/\s+/g, " ").trim()).filter(Boolean).join(`

`);
var withText = (template) => ({
  ...template,
  text: htmlToText(template.html)
});
var subscriptionLabel = (productName, planName) => {
  const qualifier = [productName, planName].filter(Boolean).join(" ");
  return qualifier ? `${qualifier} subscription` : "subscription";
};
var paymentFailedTemplate = (opts) => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  return withText({
    subject: `Action required: your ${opts?.productName ? `${opts.productName} ` : ""}payment failed`,
    html: layout("Your payment didn't go through", `<p style="font-size:14px;line-height:24px;text-align:center">
      We couldn't process the payment for your most recent ${label} invoice,
      so the plan's paid features are off until a payment goes through.
      ${link(opts?.manageBillingUrl, "Update your payment method")} to turn them
      back on.
    </p>
    ${cta(opts?.manageBillingUrl, "Update payment method")}`, opts?.manageBillingUrl)
  });
};
var paymentReceiptTemplate = (opts) => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const forLabel = label === "subscription" ? "your subscription" : `your ${label}`;
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  const when = opts?.paidOn ? ` on ${opts.paidOn}` : "";
  return withText({
    subject: `Your ${opts?.productName ? `${opts.productName} ` : ""}payment receipt`,
    html: layout("Thanks for your payment", `<p style="font-size:14px;line-height:24px;text-align:center">
      We received your payment${amount} for ${forLabel}${when}. No action is
      needed. This email is your receipt.
    </p>
    ${cta(opts?.manageBillingUrl, "View billing")}`, opts?.manageBillingUrl)
  });
};
var renewalReminderTemplate = (opts) => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const heading = label === "subscription" ? "Your subscription renews soon" : `Your ${label} renews soon`;
  const when = opts?.renewsOn ? ` on ${opts.renewsOn}` : " soon";
  return withText({
    subject: heading,
    html: layout(heading, `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label} will renew automatically${when}. No action is needed to
      stay subscribed. ${link(opts?.manageBillingUrl, "Review your plan")} to see
      what it costs, or update your billing details if they have changed.
    </p>
    ${cta(opts?.manageBillingUrl, "Manage billing")}`, opts?.manageBillingUrl)
  });
};
var isStillAhead = (when) => {
  const at = Date.parse(when);
  return Number.isNaN(at) || at > Date.now();
};
var subscriptionCanceledTemplate = (opts) => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  const ending = opts?.accessEndsAt && isStillAhead(opts.accessEndsAt) ? `. You keep access until ${opts.accessEndsAt}` : ", and the plan has ended";
  const heading = label === "subscription" ? "Your subscription was canceled" : `Your ${label} was canceled`;
  return withText({
    subject: heading,
    html: layout(heading, `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label} has been canceled${ending}.
    </p>`, opts?.manageBillingUrl)
  });
};
var spendWarningTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const usedPhrase = opts?.percentUsed != null ? `used ${opts.percentUsed}% of` : "used most of";
  return withText({
    subject: `Heads up: approaching your ${product}spending limit`,
    html: layout("You're approaching your spending limit", `<p style="font-size:14px;line-height:24px;text-align:center">
      You've ${usedPhrase} your monthly ${product}spending limit. Once you reach it,
      metered usage is paused until the next billing period or you raise the limit.
    </p>
    ${cta(opts?.manageBillingUrl, "Review spending limit")}`, opts?.manageBillingUrl)
  });
};
var softLimitReachedTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `You've reached your ${product}spending alert threshold`,
    html: layout("You've reached your spending alert threshold", `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}usage has crossed the spending alert threshold you set. This is
      an alert only, your services keep running. You can review or adjust it any time.
    </p>
    ${cta(opts?.manageBillingUrl, "Review spending limit")}`, opts?.manageBillingUrl)
  });
};
var spendLimitReachedTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}spending limit was reached`,
    html: layout("Your spending limit was reached", `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}usage reached your monthly spending limit, so metered services
      have been paused to prevent further charges. Raise your limit to resume them.
    </p>
    ${cta(opts?.manageBillingUrl, "Raise spending limit")}`, opts?.manageBillingUrl)
  });
};
var creditsExhaustedTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}credits are used up`,
    html: layout("Your credits are used up", `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used all of your included ${product}credits for this period, so
      metered services have been paused. They resume when your next period
      starts, or right away when you choose a paid plan.
    </p>
    ${cta(opts?.manageBillingUrl, "Choose a plan")}`, opts?.manageBillingUrl)
  });
};
var trialPausedTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  return withText({
    subject: `Your ${product}trial ended, add a card to resume`,
    html: layout("Your free trial ended", `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${product}trial has ended, so its paid features are off until you add
      a card. Adding a card resumes your plan.
    </p>
    ${cta(opts?.manageBillingUrl, "Add a card to resume")}
    <p style="font-size:14px;line-height:24px;text-align:center">
      If you don't ${link(opts?.manageBillingUrl, "choose a plan")}, your
      workspace may be deleted later. You will get warning emails before that
      happens. The ${link(opts?.termsUrl ?? TERMS_URL, "Terms of Service")} explain
      how this works.
    </p>`, opts?.manageBillingUrl)
  });
};
var trialEndingTemplate = (opts) => {
  const label = subscriptionLabel(opts?.productName, opts?.planName);
  return withText({
    subject: `Your ${opts?.productName ? `${opts.productName} ` : ""}free trial is ending soon`,
    html: layout("Your free trial is ending soon", `<p style="font-size:14px;line-height:24px;text-align:center">
      Your ${label === "subscription" ? "free trial" : `${label} trial`}${opts?.trialEnd ? ` ends on ${opts.trialEnd}` : " is ending soon"}.
      Add or confirm a payment method to keep your subscription active.
    </p>
    ${cta(opts?.manageBillingUrl, "Confirm payment method")}`, opts?.manageBillingUrl)
  });
};
var overageChargeFailedTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  return withText({
    subject: `Action required: your ${product}usage charge failed`,
    html: layout("We couldn't charge for your usage", `<p style="font-size:14px;line-height:24px;text-align:center">
      We were unable to collect the charge${amount} for your recent ${product}usage
      beyond your plan. To avoid your metered services being paused, please update
      your payment method.
    </p>
    ${cta(opts?.manageBillingUrl, "Update payment method")}`, opts?.manageBillingUrl)
  });
};
var creditPurchaseReceiptTemplate = (opts) => {
  const product = opts?.productName ? `${opts.productName} ` : "";
  const amount = opts?.amount ? ` of ${opts.amount}` : "";
  const credits = opts?.credits ? ` (${opts.credits})` : "";
  const when = opts?.paidOn ? ` on ${opts.paidOn}` : "";
  return withText({
    subject: `Your ${product}credit purchase receipt`,
    html: layout("Thanks for your purchase", `<p style="font-size:14px;line-height:24px;text-align:center">
      We received your payment${amount}${when} and added the ${product}credits${credits}
      to your account. No action is needed. This email is your receipt.
    </p>
    ${cta(opts?.manageBillingUrl, "View billing")}`, opts?.manageBillingUrl)
  });
};
var creditCount = (credits) => {
  const whole = Math.max(0, Math.floor(credits));
  return `${whole.toLocaleString("en-US")} ${whole === 1 ? "credit" : "credits"}`;
};
var creditBalanceLowTemplate = (opts) => {
  const balance = opts?.balanceCredits;
  const empty = balance != null && balance <= 0;
  if (empty) {
    return withText({
      subject: "You're out of Omni credits",
      html: layout("You're out of credits", `<p style="font-size:14px;line-height:24px;text-align:center">
      Your credit balance has run out, so AI features that use credits are paused
      across your Omni products. Buy credits to resume them.
    </p>
    ${cta(opts?.buyCreditsUrl, "Buy credits")}`, opts?.manageBillingUrl)
    });
  }
  const remaining = balance != null ? `Your credit balance is down to ${creditCount(balance)}.` : "Your credit balance is running low.";
  return withText({
    subject: "Your Omni credits are running low",
    html: layout("Your credits are running low", `<p style="font-size:14px;line-height:24px;text-align:center">
      ${remaining} Credits pay for AI features across your Omni products, and
      those features pause when the balance reaches zero. Top up now to keep them
      running.
    </p>
    ${cta(opts?.buyCreditsUrl, "Buy credits")}`, opts?.manageBillingUrl)
  });
};
var ALLOWANCE_LABELS = {
  ai: "AI usage",
  requests: "requests",
  emails: "emails",
  bandwidth: "bandwidth"
};
var allowancePause = (kind, productName) => {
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
var allowanceOutcome = (opts, exhausted) => {
  const resets = opts.resetsOn ? ` on ${opts.resetsOn}` : "";
  if (opts.inTrial) {
    return `${exhausted ? "From now on" : "Once it runs out"}, usage past the allowance is not billed during your trial, but it counts toward your spending limit and pauses when the limit is reached. Upgrade your plan for a larger allowance.`;
  }
  if (opts.billsOverage) {
    return `${exhausted ? "From now on" : "Once it runs out"}, usage past the allowance is billed as overage until it resets${resets}. If you have a spending limit, usage pauses when it is reached. Upgrade your plan for a larger allowance, or manage your spending limit.`;
  }
  const pause = allowancePause(opts.allowance, opts.productName);
  return exhausted ? `${pause.charAt(0).toUpperCase()}${pause.slice(1)} until it resets${resets}. Upgrade your plan for a larger allowance to keep going now.` : `When it runs out, ${pause} until it resets${resets}. Upgrade your plan for a larger allowance to avoid the interruption.`;
};
var allowanceWarningTemplate = (opts) => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const label = ALLOWANCE_LABELS[opts.allowance];
  const used = opts.percentUsed != null ? `${opts.percentUsed}% of` : "most of";
  return withText({
    subject: `You've used ${used} your included ${product}${label}`,
    html: layout(`You're close to your included ${label}`, `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used ${used} the ${label} included in your ${product}plan this
      period. ${allowanceOutcome(opts, false)}
    </p>
    ${cta(opts.manageBillingUrl, opts.billsOverage || opts.inTrial ? "Review plan" : "Upgrade plan")}`, opts.manageBillingUrl)
  });
};
var allowanceExhaustedTemplate = (opts) => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const label = ALLOWANCE_LABELS[opts.allowance];
  return withText({
    subject: `You've used all of your included ${product}${label}`,
    html: layout(`You've used all of your included ${label}`, `<p style="font-size:14px;line-height:24px;text-align:center">
      You've used all of the ${label} included in your ${product}plan this
      period. ${allowanceOutcome(opts, true)}
    </p>
    ${cta(opts.manageBillingUrl, opts.billsOverage || opts.inTrial ? "Review plan" : "Upgrade plan")}`, opts.manageBillingUrl)
  });
};
var escapeHtml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
var secondaryCta = (action) => action ? `
<p style="text-align:center;margin:-12px 0 24px">
  <a href="${action.href}" style="color:${BRAND};border:1px solid ${BRAND};border-radius:8px;padding:11px 16px;text-decoration:none;display:inline-block">${action.label}</a>
</p>`.trim() : "";
var unpaidWorkspaceDeletionTemplate = (opts) => {
  const product = opts.productName ? `${opts.productName} ` : "";
  const when = opts.daysLeft <= 1 ? "tomorrow" : `in ${opts.daysLeft} ${opts.daysLeft === 1 ? "day" : "days"}`;
  const workspace = opts.workspaceName ? `The ${escapeHtml(opts.workspaceName)} workspace` : "Your workspace";
  const until = opts.deletionDate ? ` until ${opts.deletionDate}` : "";
  const support = opts.supportEmail ?? SUPPORT_EMAIL;
  const before = opts.deletionDate ? ` before ${opts.deletionDate}` : "";
  const restore = opts.restoreDays != null ? `After deletion, support can still restore it for ${opts.restoreDays} days. After that, its data is gone for good.` : "After that, its data is gone for good.";
  return withText({
    subject: `Your ${product}workspace will be deleted ${when}`,
    html: layout(`Your workspace will be deleted ${when}`, `<p style="font-size:14px;line-height:24px;text-align:center">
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
    </p>`, opts.manageBillingUrl, support)
  });
};
export {
  allowanceExhaustedTemplate,
  allowanceWarningTemplate,
  creditBalanceLowTemplate,
  creditPurchaseReceiptTemplate,
  creditsExhaustedTemplate,
  htmlToText,
  overageChargeFailedTemplate,
  paymentFailedTemplate,
  paymentReceiptTemplate,
  productNameFromAppId,
  renewalReminderTemplate,
  softLimitReachedTemplate,
  spendLimitReachedTemplate,
  spendWarningTemplate,
  subscriptionCanceledTemplate,
  trialEndingTemplate,
  trialPausedTemplate,
  unpaidWorkspaceDeletionTemplate
};
