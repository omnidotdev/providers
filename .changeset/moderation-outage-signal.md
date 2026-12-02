---
"@omnidotdev/providers": minor
---

`createModerator` results now carry `unavailable: true` when Say Less could not be asked or understood, so a caller can show "try again" for an outage instead of the content-refused message. A reply without a boolean `result.flagged` now counts as an outage (honoring `failClosed`) instead of passing as clean
