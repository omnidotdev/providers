---
"@omnidotdev/providers": patch
---

Billing emails no longer tell the reader to visit their billing settings without a link: the footer now appears only when a billing URL is passed. `subscriptionCanceledTemplate` takes an optional `manageBillingUrl` that links its footer (still no resubscribe button). The credits-used-up email now says metered services are paused and resume at the next period or on a paid plan, with a "Choose a plan" button, instead of promising they keep running once a card is added.
