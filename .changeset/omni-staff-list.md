---
"@omnidotdev/providers": minor
---

Add `createStaffGate`, a gate backed by the single Omni staff list in Warden (`platform:omni#staff`, with `platform:omni#admin` for super-admins), so products stop trusting an email domain to decide who is staff. In `shadow` mode (the default) a gate keeps its existing decision, compares it to the staff list in the background, and logs any difference without adding latency. In `enforce` mode the staff list alone decides and fails closed when Warden is unreachable or unconfigured. `staffGateModeFromEnv` reads the mode from an env value (only `enforce` enforces). `WARDEN_RELATIONS` gains the `platform` type (`admin`, `staff`).
