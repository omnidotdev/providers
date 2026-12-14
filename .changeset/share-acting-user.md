---
"@omnidotdev/providers": minor
---

Share calls can name the signed-in user instead of forwarding their token: pass `actingUserId` and the Warden provider sends it with its service key, and Warden still checks that user is an admin. A token minted for a product's own API was refused by Warden, so sharing never loaded
