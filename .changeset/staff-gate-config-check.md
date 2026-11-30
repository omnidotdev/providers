---
"@omnidotdev/providers": minor
---

`createStaffGate` now checks its configuration when it is created. A gate with no `authz` provider and no `apiUrl` or a blank `serviceKey` logs a `staff list not configured` error once (naming the missing settings, never their values) and, in enforce mode, throws so the service fails to start instead of denying every staff check. Shadow gates keep the legacy decision. Gates expose a new `configured` flag
