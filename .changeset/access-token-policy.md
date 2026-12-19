---
"@omnidotdev/providers": minor
---

`createAccessTokenVerifier` can now accept opaque access tokens only from an API's own sign-in clients (`clientIds`), and has a `log` mode that records tokens it would refuse without refusing them, for a safe rollout. It also rides out a brief identity provider signing key outage the same way it rides out a userinfo outage.
