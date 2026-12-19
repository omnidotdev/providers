---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` can accept opaque access tokens only from an API's own sign-in clients (`clientIds`) and has a `log` mode that records tokens it would refuse without refusing them, and it now rides out a brief signing key outage the way it rides out a userinfo outage. A JWT access token with no expiry is now refused. `resolveAccessToken`'s introspection now also requires the answer to name the API's own client.
