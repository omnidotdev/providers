---
"@omnidotdev/providers": minor
---

`resolveAccessToken` takes an `audience` and refuses JWT access tokens minted for other APIs, and treats an expired or invalid JWT as refused rather than as an outage. Calls without an audience keep working for now but log a warning, and a new `opaqueTokens` option lets an API refuse opaque tokens or accept only those issued to its own client.
