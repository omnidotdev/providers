---
"@omnidotdev/providers": minor
---

Apps notice a sign-in that ended and restore it instead of showing empty pages.

- `getAuth` now reports `authStatus` (`active`, `degraded`, or `ended`). When the identity provider refuses the access token (userinfo 401, for example after a sign-out elsewhere), the session comes back `ended` with no access token and no organizations, instead of looking signed in with no workspaces. A failed refresh stays `degraded`, so a refresh race still never signs anyone out.
- `getAuth` also returns `idpSessionHash`, a fingerprint of the identity provider session the app's tokens belong to (from the ID token's `sid`).
- `useIdentitySync` takes `authStatus`, `idpSessionHash`, and optional `recheck`/`onRestore`. It restores a degraded or ended sign-in once, notices a replaced identity provider session for the same account, and returns `{ recovery, signInAgain }` so the app can render `SessionRecoveryNotice` (a short wait, or a "Sign in again" prompt when restoring did not help) instead of an empty page. A restore that already ran and failed prompts rather than redirecting again.
- Every sign-in and sign-out the hook runs on its own is coordinated across the app's tabs: one tab redirects and the others reload when it completes, so tabs no longer overwrite each other's sign-in state (`state_mismatch`). `startSignInOnce` gives a sign-in page that redirects on load the same guarantee.
- The organization hydrator's `hydrate` takes an `onRejected` callback, and userinfo errors are `UserInfoError`s carrying the HTTP `status` (`isAccessTokenRejected` checks for a refused token).
