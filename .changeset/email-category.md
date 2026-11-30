---
"@omnidotdev/providers": minor
---

`sendEmail` now accepts an optional `category` (for example `fractal.service-alerts`), so people can unsubscribe from one kind of email without losing the rest. Herald skips a recipient who unsubscribed from the category, adds one-click unsubscribe headers for it, and puts each recipient's own unsubscribe link in a link whose `href` is `{{unsubscribeUrl}}` (or where the placeholder stands alone in a plain-text body), or adds one at the end. The placeholder is filled nowhere else, so text echoed from someone else can never carry the link.

For a categorized send, the result lists each recipient's outcome in `recipients` (`sent` with its `messageId` and `unsubscribeUrl`, or `skipped` with its `reason`), sets `skipped` when nothing was sent because every recipient had unsubscribed, and carries `unsubscribeUrl` when there was a single recipient. A skip is not a failure, so `success` stays true and the send is not retried. A categorized send can't have `cc` or `bcc`, since each person gets their own link. Sends without a category are unchanged.
