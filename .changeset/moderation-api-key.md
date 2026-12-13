---
"@omnidotdev/providers": minor
---

`createModerator` takes an optional `apiKey`, sent to Say Less in the `x-api-key` header. Say Less is moving to required API keys, so a service that moderates text should pass its key (`SAY_LESS_API_KEY`) before keyless requests are turned off
