---
"@omnidotdev/providers": minor
---

`@omnidotdev/providers/graphql-cost` also exports `createQueryLimitsPlugin`, so a GraphQL server whose Postgraphile predates the utilities the `graphql` entry loads (or that does not have graphile-export installed) can adopt the page size and cost limits.
