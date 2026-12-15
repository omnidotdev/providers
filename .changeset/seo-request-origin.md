---
"@omnidotdev/providers": minor
---

The sitemap and robots handlers no longer need the site's address up front. A sitemap without an `origin` builds its links from the address the request came in on, and robots.txt can name its sitemap as `/sitemap.xml`, written out in full for whichever host is asking. An app whose base URL lives only in an env still points crawlers home.
