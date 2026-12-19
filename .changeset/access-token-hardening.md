---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` and `resolveAccessToken` now accept only EdDSA-signed JWTs (Gatekeeper's algorithm, configurable with `algorithms`) and split a comma-separated `audience` string. In `enforce` mode an API with no `clientIds` now refuses every opaque access token unless it passes `opaqueClients: "any"`, and `log` mode now leaves a token whose signing key is unavailable or not yet known to userinfo instead of refusing it.
