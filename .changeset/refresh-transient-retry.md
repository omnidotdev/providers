---
"@omnidotdev/providers": patch
---

`ensureFreshAccessToken` retries a token fetch that fails with Better Auth's generic `FAILED_TO_GET_ACCESS_TOKEN` twice (after 300 ms and 1.2 s) before rethrowing it, so a passing network or identity provider error is no longer read as a dead refresh token by apps that sign out on `isInvalidGrant`. Pass `retryDelaysMs` to change or disable the waits
