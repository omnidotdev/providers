---
"@omnidotdev/providers": patch
---

Export `createAccessTokenVerifier` (with `AuthenticationError`, `createAuthQueryClient`, `createGetOrganizationClaimsFromCache`, `extractBearerToken`, `ACCESS_TOKEN_ERROR` and `isJwtFormat`) from the package root and `@omnidotdev/providers/auth` too, so APIs on an older PostGraphile (which cannot load the graphql entry's schema plugins) and plain REST routes can use the shared token check. Within one built entry these are the same objects as the graphql entry's; import them all from one entry so `instanceof AuthenticationError` holds
