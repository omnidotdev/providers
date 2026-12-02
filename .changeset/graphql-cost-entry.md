---
"@omnidotdev/providers": minor
---

Add `@omnidotdev/providers/graphql-cost`, exporting `computeQueryCost` and `DEFAULT_MAX_PAGE_SIZE` on their own, so an app's query cost test can price its operations the way its API does without loading the server packages (Postgraphile, graphile-export) the `graphql` entry needs.
