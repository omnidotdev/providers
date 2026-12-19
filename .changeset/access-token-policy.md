---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` can accept opaque access tokens only from an API's own sign-in clients (`clientIds`), has a `log` mode that records tokens it would refuse without refusing them, and rides out a brief signing key outage. It now refuses JWT access tokens with no expiry, and `resolveAccessToken` introspection requires the answer to name the API's own client.
