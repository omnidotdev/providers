---
"@omnidotdev/providers": minor
---

`submitApplication` now carries the applicant's Gatekeeper id as `identityProviderId` when you pass it, so Bifrost can auto-approve Omni staff applications. Register `applicationSubmittedSchemaRegistrations` (version 1 plus a backward compatible version 2 that accepts the field) to validate it. Staff gates in enforce mode no longer need a legacy decision: `legacyAllowed` is optional and defaults to false, so an enforcing gate calls `isStaff({ userId })` (a shadow-mode gate that omits it denies everyone).
