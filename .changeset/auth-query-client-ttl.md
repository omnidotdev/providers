---
"@omnidotdev/providers": patch
---

`createAuthQueryClient` now reuses a token's userinfo claims for at most 30 seconds and drops them after a minute, so an API that reads through it with `fetchQuery` stops accepting a signed-out or expired token within 30 seconds. Read through `fetchQuery`, not `ensureQueryData`: on a server, `ensureQueryData` serves the cached claims until the process restarts
