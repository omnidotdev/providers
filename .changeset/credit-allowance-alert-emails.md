---
"@omnidotdev/providers": minor
---

Add low-credit and included-allowance billing emails

`billing-emails` gains `creditBalanceLowTemplate` (the shared credit balance is running low, shown in credits, with a Buy credits link; a separate "out of credits" variant at zero), and `allowanceWarningTemplate` / `allowanceExhaustedTemplate` for a plan's included monthly AI usage, requests, or emails: each says what happens when the allowance runs out (the feature pauses, or usage past it is billed as overage, pausing at a spending limit when the account has one) and links to upgrading the plan.
