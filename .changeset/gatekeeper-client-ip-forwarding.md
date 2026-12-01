---
"@omnidotdev/providers": minor
---

`GatekeeperOrgClient` takes an optional `forwarder` (the app's OAuth client id and secret, plus a getter for the current request's client IP) and passes the end user's IP on to Gatekeeper with every user call, so Gatekeeper's per-IP limits count each user instead of the app's server. `gatekeeperForwardingHeaders` builds the same headers for an app's own Gatekeeper calls
