---
"@omnidotdev/providers": minor
---

Provider factories now log a warning and fall back to a safe provider when their URL or other required config is missing, instead of throwing. Authorization fails closed and denies every permission check, and billing falls back to the free tier.
