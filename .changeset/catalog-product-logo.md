---
"@omnidotdev/providers": minor
---

Add product logos to the public catalog. `PublicProduct.logo` carries each product's logo kit (vector mark, PNG sizes, favicon, app icons; fall back to the emoji `icon` when absent), and the new `@omnidotdev/providers/brand-sync` entry's `syncBrandKit(productId)` pulls a product's kit into its repo (`public/brand/`) so apps never keep their own logo copies, and `toBrandTokens(product)` turns a catalog product into a W3C design-token brand kit (brand color plus logo kit) for tools like Aura
