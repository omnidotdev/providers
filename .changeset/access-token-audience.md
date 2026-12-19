---
"@omnidotdev/providers": minor
---

`resolveAccessToken` now takes an `audience` and refuses a JWT access token minted for another API or for an MCP server, without retrying it against userinfo, and an expired or invalid JWT now reads as a refused token rather than an outage. Calls without an audience still work for now but log a warning, and a new `opaqueTokens` option lets an API refuse opaque tokens or accept only those issued to its own client.
