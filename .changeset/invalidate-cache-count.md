---
"@omnidotdev/providers": minor
---

`billing.invalidateCache(entityType, entityId)` now returns how many live cached entitlement entries it removed (`0` on the noop provider), so a receiver can log and prove that an entitlement event actually cleared a cached plan. Callers that ignore the return value are unaffected.
