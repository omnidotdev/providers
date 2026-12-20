---
"@omnidotdev/providers": minor
---

Add `NoRelationFiltersPlugin` and `createNoRelationFiltersPlugin` to `@omnidotdev/providers/graphql` to turn off GraphQL filters on related rows, with an optional whitelist, and `assertNoUnlistedRelationFilters` to `@omnidotdev/providers/graphql-surface` to fail tests when a schema exposes one that is not whitelisted. Relation filters skip an API's row scoping, so they could reveal rows a caller cannot otherwise read.
