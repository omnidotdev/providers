---
"@omnidotdev/providers": patch
---

A request refused by the query limits plugin (page size or cost) now answers HTTP 400 instead of 200, so clients and proxies treat it as a client error and do not retry it.
