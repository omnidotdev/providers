---
"@omnidotdev/providers": minor
---

Add `createStaffGate`, a gate backed by the single Omni staff list in Warden (`platform:omni#staff`, with `platform:omni#admin` for super-admins), so products stop trusting an email domain to decide who is staff. Pass the Warden `apiUrl` and `serviceKey` and the gate builds its own provider, so staff checks never trip the circuit breaker a service's other permission checks share. In `shadow` mode (the default) a gate keeps its existing decision, compares it to the staff list in the background, and logs any difference (once per user per 10 minutes, never an email) without adding latency. In `enforce` mode the staff list alone decides and fails closed when Warden is unreachable, unconfigured or gives a malformed answer. `staffGateModeFromEnv` reads the mode from an env value (only `enforce` enforces). `WARDEN_RELATIONS` gains the `platform` type (`admin`, `staff`).
