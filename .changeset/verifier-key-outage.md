---
"@omnidotdev/providers": patch
---

`createAccessTokenVerifier` now reports an identity provider signing key outage as unavailable instead of as an invalid token, so a brief outage no longer signs people out.
