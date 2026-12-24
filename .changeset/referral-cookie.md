---
"@omnidotdev/providers": minor
---

Add `@omnidotdev/providers/referral`, the shared partner referral cookie helper: capture `?ref=` on a page, set the cookie from a server, and read it back at sign-up. Over HTTPS the cookie is now `SameSite=None`, so a referral survives sign-ins that return through a cross-site POST.
