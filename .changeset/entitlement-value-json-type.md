---
"@omnidotdev/providers": minor
---

`Entitlement.value` and `checkEntitlement` are now typed as `EntitlementValue` (`string | number | boolean | null`), matching what Aether sends: limits and flags arrive as JSON numbers, only `tier` as a string. Code that called string methods on a value (for example `.trim()`) now fails to compile instead of throwing at runtime, so read values by type. `isWithinLimit` enforces an explicit numeric `0` instead of falling back to the tier default, and reads a non-string tier as `free`.
