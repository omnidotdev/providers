---
"@omnidotdev/providers": minor
---

Add `@omnidotdev/providers/net`, a server-only `safeFetch` for URLs that users supply, with `checkUrl` and `assertPublicHost` for code that only validates a URL, plus `isPublicAddress`, `pinnedLookup`, and a `SafeFetchError` whose typed `code` and plain message are safe to show. The socket dials only the address that was checked, so a name that answers public once and private the next time gets nowhere, and each redirect is checked again at its own door. A link aimed at cloud metadata or a cluster service stops at the gate with a plain message.
