---
"@omnidotdev/providers": patch
---

`isWithinLimit` no longer treats an entitlement value that is not a limit (garbled text, a negative number other than -1, a boolean) as unlimited; it falls back to the tier default. `-1`, `"-1"` and `"unlimited"` still mean no limit.
