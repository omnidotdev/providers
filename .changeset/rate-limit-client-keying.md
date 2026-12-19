---
"@omnidotdev/providers": minor
---

Breaking: `clientIp` and `clientIpKey` now read the right-most `x-forwarded-for` entry by default (`trustedProxyHops` defaults to 1, and `x-real-ip` is no longer read), `clientIpKey` counts an IPv6 client as its /64 and an IPv4-mapped address as IPv4 (new `rateLimitAddress`), and `identityKey` keys only on a required `verifiedSubject` (the subject the caller's auth layer checked, or `null`), falling back to the client IP. Rate limits can no longer be dodged by rewriting `x-forwarded-for`, rotating IPv6 addresses, or sending a forged token.
