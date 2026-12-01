---
"@omnidotdev/providers": minor
---

Managed AI sign-in (`createManagedAiAuth`) now asks for offline access and renews itself with its refresh token when the access token runs out, instead of sending the person back through sign-in. Only a refused refresh token (`invalid_grant`) ends the sign-in: a network or server error is retried once shortly after (set the wait with `refreshRetryMs`), an unexpired access token keeps working meanwhile, and the sign-in is kept for the next try. Signing out also revokes the refresh token. The refresh token is kept in the same store as the access token, and a renewal that does not rotate it keeps the old one
