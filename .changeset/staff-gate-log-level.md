---
"@omnidotdev/providers": patch
---

Staff gate log lines now keep their real severity (`warn` for a shadow mismatch, `error` for an enforce failure) and report the checked tier as `staffLevel`. The shared logger also no longer lets a caller's data overwrite `level`, `module` or `message`.
