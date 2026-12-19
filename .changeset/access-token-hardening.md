---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` and `resolveAccessToken` now accept only EdDSA-signed JWTs and split comma-separated audiences, and `log` mode leaves a token with an unavailable or unknown signing key to userinfo instead of refusing it. With `mode: "enforce"` and no `clientIds`, opaque access tokens are now refused unless `opaqueClients: "any"` is set, so set one of them when upgrading.
