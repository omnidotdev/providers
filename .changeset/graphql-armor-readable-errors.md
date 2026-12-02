---
"@omnidotdev/providers": patch
---

GraphQL queries refused by the armor cost, depth or token limits now get the readable limit error instead of a 500 "Unexpected error": the graphql entry uses the service's own graphql copy instead of bundling one. A missing or malformed `maxCost` (NaN when the env var is unset) now falls back to a default cost limit of 1000 instead of disabling the limit.
