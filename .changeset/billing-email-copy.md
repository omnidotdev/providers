---
"@omnidotdev/providers": patch
---

Billing emails now match what actually happens and carry a plain-text part:

- The trial-ended email no longer promises the data is kept safe. It says the paid features are off until a card is added, that adding a card resumes the plan, and that a workspace left without a plan may be deleted later after warning emails, linking "choose a plan" and the Terms of Service. `graceDays` is deprecated and ignored, since the schedule lives in the Terms.
- The subscription-canceled email says "You keep access until {date}" only when `accessEndsAt` is still ahead; when it has passed, or is not given, it says the plan has ended.
- The payment-failed email says plainly that the plan's paid features are off until a payment goes through, and links "Update your payment method".
- The renewal reminder no longer quotes an amount: it links "Review your plan" instead. `amount` is deprecated and ignored.
- Every billing email footer now has "Questions? Email support@omni.dev" as a mailto link.
- Every template returns a `text` part listing each linked URL (new `htmlToText` export), and email params take an optional `text` alternative that the Herald provider sends alongside an HTML body.
- The unpaid workspace deletion warning takes an optional `selfServeUrl` that links its self-serve copy instructions.
