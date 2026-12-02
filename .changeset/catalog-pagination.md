---
"@omnidotdev/providers": patch
---

`fetchPublicCatalog` reads omni-api's catalog a page of 100 at a time, following `pageInfo` through any list longer than a page, instead of asking for up to 200 products and 1000 product links in one request. omni-api is moving to a 100-row page limit; the old query would have been refused. Nested lists (deployment methods, link relations) ask for up to 20.
