---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` and `resolveAccessToken` now accept only EdDSA-signed JWTs (Gatekeeper's algorithm, configurable with `algorithms`) and split a comma-separated `audience` string. With `mode: "enforce"` set and no `clientIds`, every opaque access token is now refused unless `opaqueClients: "any"` is passed; when upgrading, set `clientIds` or `opaqueClients: "any"`. `log` mode now leaves a token whose signing key is unavailable or not yet known to userinfo instead of refusing it.
