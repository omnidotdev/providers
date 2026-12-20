---
"@omnidotdev/providers": patch
---

The GraphQL query cost limit now prices each fragment once, so checking a request's cost stays fast however often its fragments are spread.
