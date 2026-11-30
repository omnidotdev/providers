---
"@omnidotdev/providers": minor
---

`syncBrandKit` now also writes native app icons from a product's logo kit: `app-icon-1024.png` (opaque, for Tauri and Expo app icons), plus the Android adaptive icon layers `adaptive-foreground-1024.png` and `adaptive-monochrome-1024.png`, and records the tile color in `brand.json` as `appIconBackground`. `ProductLogo` gains the matching optional `appIcon` and `adaptive` fields
