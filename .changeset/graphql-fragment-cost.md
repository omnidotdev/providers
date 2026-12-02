---
"@omnidotdev/providers": patch
---

`createArmorPlugins` no longer rejects GraphQL queries as too expensive or too deep just for being written with fragments: a fragment spread now counts the same as the fields it selects, at the depth they sit
