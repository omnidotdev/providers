---
"@omnidotdev/providers": patch
---

GraphQL queries refused by the armor limits now get the readable limit error in services that bundle their server with `bun build` too (v0.22.4 fixed it only for unbundled servers): the graphql entry bundles graphql-armor's ESM build, so it imports graphql statically and the service's bundler resolves it to the same copy as its GraphQL server.
