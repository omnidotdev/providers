---
"@omnidotdev/providers": patch
---

Importing `@omnidotdev/providers/auth` no longer requires better-auth: `redactSessionToken` loads it on first use, so services that do not use better-auth can import the auth entry without crashing. better-auth stays an optional peer dependency.
