---
"@omnidotdev/providers": minor
---

`createQueryLimitsPlugin` now refuses a GraphQL document over 1000 tokens while it is parsed, configurable with `maxTokens` and turned off with `maxTokens: false`. This stops an oversized document from tying up the server during validation, and `createArmorPlugins` now applies the same limit once instead of graphql-armor's own.
