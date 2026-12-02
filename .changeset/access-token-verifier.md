---
"@omnidotdev/providers": minor
---

Add `createAccessTokenVerifier` to `@omnidotdev/providers/graphql`, the shared bearer-token check for APIs. A JWT access token must carry a valid signature, the expected issuer, one of the API's accepted audiences (its registered resource) and a `scope` claim, so ID tokens and tokens minted for another API are refused. Every token, JWT or opaque, is then validated by Gatekeeper's userinfo with the 30-second cache, and the last good claims ride out a brief userinfo outage (a refusal is never papered over)
