---
"@omnidotdev/providers": patch
---

`createAccessTokenVerifier` now follows the fleet's userinfo outage policy: only a 5xx, a 429 or a network error counts as userinfo being unavailable (any other failure is a refusal), the last verified claims are served for at most 5 minutes during an outage with a warning logged, and a refused token's cached claims are dropped so a later outage cannot bring them back
