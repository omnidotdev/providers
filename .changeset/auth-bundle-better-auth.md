---
"@omnidotdev/providers": patch
---

A service that bundles its server with `bun build` and does not install better-auth builds again: `redactSessionToken` loads `better-auth/api` through a non-literal specifier, so the bundler no longer tries to resolve the optional peer at build time.
