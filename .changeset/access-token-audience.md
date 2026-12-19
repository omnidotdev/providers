---
"@omnidotdev/providers": minor
---

`resolveAccessToken` now takes an `audience` and refuses a JWT access token minted for another API or for an MCP server, without retrying it against userinfo. A new `opaqueTokens` option lets an API refuse opaque tokens or accept only those issued to its own client; calling it without an audience still works for now but logs a warning, and a later release will refuse every JWT in that case.
