---
"@omnidotdev/providers": patch
---

The query cost limit no longer multiplies a list selecting only its `totalCount` or `pageInfo` by the page size: Postgres counts those rows without returning them, so a count-only connection costs the same as a single object.
