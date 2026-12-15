---
"@omnidotdev/providers": minor
---

Add `@omnidotdev/providers/seo`, so every Omni web app serves `robots.txt`, `/sitemap.xml`, and its JSON-LD from one shared, tested source instead of a hand-written copy. A sitemap that cannot reach its feed answers 503 and asks crawlers to come back later, rather than telling them every page is gone, and a bio that says `</script>` stays a bio. Billing gains `tierFromEntitlements` to read a workspace's plan, and the account links gain `hubPrivacyUrl`, the one door to a user's data download and account deletion.
