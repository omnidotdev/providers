import { describe, expect, it } from "bun:test";

import {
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
  unpaidWorkspaceDeletionTemplate,
} from "../../src/billing-emails";

import type { BillingTemplate } from "../../src/billing-emails";

describe("productNameFromAppId", () => {
  it("title-cases a simple id", () => {
    expect(productNameFromAppId("fractal")).toBe("Fractal");
  });

  it("applies canonical overrides", () => {
    expect(productNameFromAppId("myfi")).toBe("MyFi");
    expect(productNameFromAppId("omni-api")).toBe("Omni API");
    expect(productNameFromAppId("life-json")).toBe("life.json");
  });

  it("title-cases each word of an unmapped multi-word id", () => {
    expect(productNameFromAppId("see-less")).toBe("See Less");
  });

  it("returns undefined for a missing id", () => {
    expect(productNameFromAppId(undefined)).toBeUndefined();
  });
});

describe("billing email templates", () => {
  it("renewal reminder names the product in the subject", () => {
    const { subject, html } = renewalReminderTemplate({
      productName: "Fractal",
      planName: "Pro",
      renewsOn: "September 10, 2026",
      amount: "$20.00",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(subject).toBe("Your Fractal Pro subscription renews soon");
    expect(html).toContain("September 10, 2026");
    // No price: the plan page shows it
    expect(html).not.toContain("$20.00");
    expect(html).toContain(
      '<a href="https://example.com/billing" style="color:#00a3a2">Review your plan</a>',
    );
  });

  it("payment failed says paid features are off and links the fix", () => {
    const { html, text } = paymentFailedTemplate({
      productName: "Fractal",
      planName: "Pro",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(html).toContain(
      "the plan's paid features are off until a payment goes through",
    );
    expect(html).not.toContain("avoid any interruption");
    expect(text).toContain(
      "Update your payment method (https://example.com/billing) to turn them back on.",
    );
  });

  it("receipt names product, amount, and date", () => {
    const { subject, html } = paymentReceiptTemplate({
      productName: "Fractal",
      amount: "$20.00",
      paidOn: "September 10, 2026",
    });
    expect(subject).toBe("Your Fractal payment receipt");
    expect(html).toContain("$20.00");
    expect(html.toLowerCase()).toContain("receipt");
  });

  it("cancellation degrades to a generic subject without a product", () => {
    expect(subscriptionCanceledTemplate().subject).toBe(
      "Your subscription was canceled",
    );
  });

  it("cancellation links the footer to billing when a URL is given", () => {
    const { html } = subscriptionCanceledTemplate({
      productName: "Fractal",
      manageBillingUrl: "https://account.omni.dev/billing",
    });
    expect(html).toContain('href="https://account.omni.dev/billing"');
    expect(html).toContain("your billing settings</a>");
  });

  it("leaves out the billing footer line when no URL is known", () => {
    const { html, text } = subscriptionCanceledTemplate({
      productName: "Fractal",
    });
    expect(html).not.toContain("billing settings");
    // Support stays reachable either way
    expect(html).toContain('href="mailto:support@omni.dev"');
    expect(text).toContain("Questions? Email support@omni.dev.");
  });

  it("credits-exhausted says services are paused and links to a plan", () => {
    const { html } = creditsExhaustedTemplate({
      productName: "Fractal",
      manageBillingUrl: "https://account.omni.dev/billing",
    });
    expect(html).toContain("have been paused");
    expect(html).toContain("Choose a plan");
    expect(html).not.toContain("without interruption");
    expect(html).toContain('href="https://account.omni.dev/billing"');
  });

  it("overage-charge-failed is action-required and names the product + amount", () => {
    const { subject, html } = overageChargeFailedTemplate({
      productName: "Fractal",
      amount: "$4.20",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(subject).toBe("Action required: your Fractal usage charge failed");
    expect(html).toContain("$4.20");
    expect(html).toContain("https://example.com/billing");
  });

  it("credit-purchase receipt names product, amount, and credits", () => {
    const { subject, html } = creditPurchaseReceiptTemplate({
      productName: "Aspen",
      amount: "$10.00",
      credits: "1,000 credits",
      paidOn: "September 4, 2026",
    });
    expect(subject).toBe("Your Aspen credit purchase receipt");
    expect(html).toContain("$10.00");
    expect(html).toContain("1,000 credits");
    expect(html.toLowerCase()).toContain("receipt");
  });
});

describe("credit balance low template", () => {
  it("shows the remaining balance in credits and links to buying more", () => {
    const { subject, html } = creditBalanceLowTemplate({
      balanceCredits: 1234.56,
      buyCreditsUrl: "https://account.omni.dev/billing?tab=ai",
      manageBillingUrl: "https://account.omni.dev/billing",
    });
    expect(subject).toBe("Your Omni credits are running low");
    expect(html).toContain("1,234 credits");
    expect(html).toContain("https://account.omni.dev/billing?tab=ai");
    expect(html).toContain("Buy credits");
  });

  it("uses the singular for one credit", () => {
    expect(creditBalanceLowTemplate({ balanceCredits: 1 }).html).toContain(
      "down to 1 credit.",
    );
  });

  it("says the credits ran out at or below zero", () => {
    for (const balanceCredits of [0, -12]) {
      const { subject, html } = creditBalanceLowTemplate({ balanceCredits });
      expect(subject).toBe("You're out of Omni credits");
      expect(html).toContain("paused");
      expect(html).not.toContain("-12");
    }
  });

  it("degrades without a balance or link", () => {
    const { html } = creditBalanceLowTemplate();
    expect(html).toContain("running low");
    expect(html).not.toContain("Buy credits");
  });
});

describe("allowance alert templates", () => {
  it("a warning names the product, the share used, and what pauses", () => {
    const { subject, html } = allowanceWarningTemplate({
      productName: "MyFi",
      allowance: "ai",
      percentUsed: 90,
      resetsOn: "December 1, 2026",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(subject).toBe("You've used 90% of your included MyFi AI usage");
    expect(html).toContain("AI features in MyFi pause");
    expect(html).toContain("December 1, 2026");
    expect(html).toContain("Upgrade plan");
    expect(html).toContain("https://example.com/billing");
  });

  it("exhaustion says sending is paused on a plan without overage", () => {
    const { subject, html } = allowanceExhaustedTemplate({
      productName: "Herald",
      allowance: "emails",
    });
    expect(subject).toBe("You've used all of your included Herald emails");
    expect(html).toContain("Sending from Herald pauses until it resets");
  });

  it("refused requests are named for a requests allowance", () => {
    const { html } = allowanceExhaustedTemplate({
      productName: "Synapse",
      allowance: "requests",
    });
    expect(html).toContain("New requests to Synapse are refused");
  });

  it("a plan with overage bills past the allowance instead of pausing", () => {
    const warning = allowanceWarningTemplate({
      productName: "Synapse",
      allowance: "requests",
      percentUsed: 90,
      billsOverage: true,
      manageBillingUrl: "https://example.com/billing",
    });
    expect(warning.html).toContain(
      "Once it runs out, usage past the allowance is billed as overage",
    );
    // True whether or not the account has a hard limit
    expect(warning.html).toContain(
      "If you have a spending limit, usage pauses when it is reached",
    );
    expect(warning.html).not.toContain("up to your spending limit");
    expect(warning.html).not.toContain("refused");
    expect(warning.html).toContain("Review plan");

    const exhausted = allowanceExhaustedTemplate({
      allowance: "emails",
      billsOverage: true,
    });
    expect(exhausted.subject).toBe("You've used all of your included emails");
    expect(exhausted.html).toContain("From now on, usage past the allowance");
  });

  it("a bandwidth warning names the share used and bills past the allowance", () => {
    const { subject, html } = allowanceWarningTemplate({
      productName: "Fractal",
      allowance: "bandwidth",
      percentUsed: 80,
      billsOverage: true,
      resetsOn: "January 1, 2027",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(subject).toBe("You've used 80% of your included Fractal bandwidth");
    expect(html).toContain("the bandwidth included in your Fractal plan");
    expect(html).toContain(
      "billed as overage until it resets on January 1, 2027",
    );
  });

  it("a trial says usage past the allowance is not billed", () => {
    const warning = allowanceWarningTemplate({
      productName: "Fractal",
      allowance: "bandwidth",
      percentUsed: 80,
      inTrial: true,
      resetsOn: "January 1, 2027",
      manageBillingUrl: "https://example.com/billing",
    });
    expect(warning.html).toContain(
      "Once it runs out, usage past the allowance is not billed during your trial",
    );
    expect(warning.html).toContain("counts toward your spending limit");
    expect(warning.html).not.toContain("billed as overage");
    expect(warning.html).toContain("Review plan");

    const exhausted = allowanceExhaustedTemplate({
      productName: "Fractal",
      allowance: "bandwidth",
      inTrial: true,
      // A trial never bills overage, whatever the plan does after it
      billsOverage: true,
    });
    expect(exhausted.html).toContain(
      "From now on, usage past the allowance is not billed during your trial",
    );
    expect(exhausted.html).not.toContain("billed as overage");
  });

  it("bandwidth on a plan without overage pauses the services", () => {
    const { html } = allowanceExhaustedTemplate({
      productName: "Fractal",
      allowance: "bandwidth",
    });
    expect(html).toContain("Your Fractal services pause until it resets");
  });
});

describe("unpaid workspace deletion template", () => {
  const actions = {
    primaryAction: {
      href: "https://account.omni.dev/billing?detail=fractal&workspace=acme",
      label: "Add a card for Pro",
    },
    secondaryAction: {
      href: "https://account.omni.dev/billing?detail=fractal&workspace=acme",
      label: "Switch to Hobby",
    },
  };

  it("names the deletion date, both choices, the copy path and the restore window", () => {
    const { subject, html } = unpaidWorkspaceDeletionTemplate({
      productName: "Fractal",
      workspaceName: "Acme",
      daysLeft: 7,
      deletionDate: "December 29, 2026",
      restoreDays: 7,
      ...actions,
    });
    expect(subject).toBe("Your Fractal workspace will be deleted in 7 days");
    expect(html).toContain("The Acme workspace is paused");
    expect(html).toContain("until December 29, 2026");
    expect(html).toContain("Add a card for Pro");
    expect(html).toContain("Switch to Hobby");
    expect(html).toContain("detail=fractal&workspace=acme");
    expect(html).toContain('href="mailto:support@omni.dev"');
    expect(html).toContain("restore it for 7 days");
    // No prices: the plan page shows them
    expect(html).not.toMatch(/\$\d/);
  });

  it("offers a self-serve copy ahead of support when there is one", () => {
    const { html } = unpaidWorkspaceDeletionTemplate({
      daysLeft: 7,
      selfServeCopy: "Download your database backups from the dashboard",
    });
    expect(html).toContain(
      "Want a copy of your data first? Download your database backups from the dashboard, or write to",
    );
  });

  it("says tomorrow on the final warning", () => {
    expect(
      unpaidWorkspaceDeletionTemplate({ productName: "Fractal", daysLeft: 1 })
        .subject,
    ).toBe("Your Fractal workspace will be deleted tomorrow");
  });

  it("escapes a workspace name", () => {
    const { html } = unpaidWorkspaceDeletionTemplate({
      workspaceName: '<img src=x onerror="a">',
      daysLeft: 7,
    });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});

describe("trial paused template", () => {
  const billing = "https://account.omni.dev/billing";

  it("says paid features are off until a card is added and links each step", () => {
    const { subject, html, text } = trialPausedTemplate({
      productName: "Fractal",
      manageBillingUrl: billing,
    });
    expect(subject).toBe("Your Fractal trial ended, add a card to resume");
    expect(html).toContain("paid features are off until you add");
    expect(html).toContain("Adding a card resumes your plan");
    expect(html).toContain(`href="${billing}"`);
    expect(text).toContain(`Add a card to resume (${billing})`);
    expect(text).toContain(`If you don't choose a plan (${billing})`);
  });

  it("never promises the data is kept, and warns about deletion via the Terms", () => {
    const { html, text } = trialPausedTemplate({
      productName: "Fractal",
      graceDays: 30,
      manageBillingUrl: billing,
    });
    expect(html).not.toContain("kept safe");
    expect(html).not.toContain("is kept");
    expect(html).not.toContain("apps have been paused");
    expect(text).toContain("your workspace may be deleted later");
    expect(text).toContain("You will get warning emails before that happens");
    // The schedule lives in the Terms, not the email
    expect(html).not.toContain("30");
    expect(html).toContain('href="https://omni.dev/legal/terms"');
    expect(text).toContain(
      "Terms of Service (https://omni.dev/legal/terms) explain how this works",
    );
  });

  it("reads the same for any product", () => {
    const { html } = trialPausedTemplate({ productName: "Beacon" });
    expect(html).toContain("Your Beacon trial has ended");
    expect(html).not.toContain("Fractal");
  });
});

describe("subscription canceled template", () => {
  it("keeps access until a date still ahead", () => {
    const { html } = subscriptionCanceledTemplate({
      productName: "Fractal",
      planName: "Pro",
      accessEndsAt: "2999-12-01",
    });
    expect(html).toContain(
      "Your Fractal Pro subscription has been canceled. You keep access until 2999-12-01.",
    );
    expect(html).not.toContain("has ended");
  });

  it("says the plan has ended for a date already past", () => {
    const { html } = subscriptionCanceledTemplate({
      productName: "Fractal",
      accessEndsAt: "2020-01-01",
    });
    expect(html).toContain(
      "Your Fractal subscription has been canceled, and the plan has ended.",
    );
    expect(html).not.toContain("keep access");
  });

  it("says the plan has ended on the day access ended", () => {
    const today = new Date().toISOString().slice(0, 10);
    const { html } = subscriptionCanceledTemplate({ accessEndsAt: today });
    expect(html).toContain("the plan has ended");
  });

  it("says the plan has ended without a date", () => {
    expect(subscriptionCanceledTemplate().html).toContain(
      "Your subscription has been canceled, and the plan has ended.",
    );
  });
});

describe("plain-text parts", () => {
  const billing =
    "https://account.omni.dev/billing?detail=fractal&workspace=acme";
  const opts = { productName: "Fractal", manageBillingUrl: billing };

  const templates: Record<string, BillingTemplate> = {
    paymentFailed: paymentFailedTemplate(opts),
    paymentReceipt: paymentReceiptTemplate(opts),
    renewalReminder: renewalReminderTemplate(opts),
    subscriptionCanceled: subscriptionCanceledTemplate(opts),
    spendWarning: spendWarningTemplate(opts),
    softLimitReached: softLimitReachedTemplate(opts),
    spendLimitReached: spendLimitReachedTemplate(opts),
    creditsExhausted: creditsExhaustedTemplate(opts),
    trialPaused: trialPausedTemplate(opts),
    trialEnding: trialEndingTemplate(opts),
    overageChargeFailed: overageChargeFailedTemplate(opts),
    creditPurchaseReceipt: creditPurchaseReceiptTemplate(opts),
    creditBalanceLow: creditBalanceLowTemplate({
      buyCreditsUrl: "https://account.omni.dev/billing?tab=ai",
      manageBillingUrl: billing,
    }),
    allowanceWarning: allowanceWarningTemplate({ ...opts, allowance: "ai" }),
    allowanceExhausted: allowanceExhaustedTemplate({
      ...opts,
      allowance: "requests",
    }),
    unpaidWorkspaceDeletion: unpaidWorkspaceDeletionTemplate({
      ...opts,
      daysLeft: 7,
      primaryAction: { href: billing, label: "Choose a plan" },
      selfServeCopy: "Download your database backups",
      selfServeUrl: "https://fractal.omni.dev/backups",
    }),
  };

  for (const [name, { html, text }] of Object.entries(templates)) {
    it(`${name} lists every linked URL in its text part`, () => {
      const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        const url = href?.replace(/^mailto:/, "") ?? "";
        expect(text).toContain(url);
      }
      expect(text).not.toContain("<");
      expect(text).not.toContain("&amp;");
    });

    it(`${name} links support and quotes no prices`, () => {
      expect(html).toContain('href="mailto:support@omni.dev"');
      expect(text).toContain("support@omni.dev");
      expect(html).not.toMatch(/\$\d/);
    });
  }

  it("writes each link as its label and URL", () => {
    expect(
      htmlToText(
        '<p>Go to <a href="https://example.com/a?b=1&amp;c=2" style="x">billing</a>.</p><p>Email <a href="mailto:help@example.com">help@example.com</a></p>',
      ),
    ).toBe(
      "Go to billing (https://example.com/a?b=1&c=2).\n\nEmail help@example.com",
    );
  });

  it("links the self-serve copy in the deletion warning", () => {
    const { html } = templates.unpaidWorkspaceDeletion as BillingTemplate;
    expect(html).toContain(
      'href="https://fractal.omni.dev/backups" style="color:#00a3a2">Download your database backups</a>, or write to',
    );
  });
});
