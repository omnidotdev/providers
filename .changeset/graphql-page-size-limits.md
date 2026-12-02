---
"@omnidotdev/providers": minor
---

GraphQL list fields now have a page size limit, and the query cost limit prices lists at the rows they read. `createArmorPlugins` includes a new query limits plugin (also exported on its own as `createQueryLimitsPlugin`) that:

- refuses a `first` or `last` over 100 (set `maxPageSize` to change it), whether written inline or passed as a variable; fetch more a page at a time with `after: pageInfo.endCursor`
- gives a paginated field queried with neither `first` nor `last` a default page size (`defaultPageSize`, the max page size unless set), so a query that leaves pagination out can no longer read a whole table
- prices each list at the rows it reads: the `first`/`last` sent in the variables, or the default page size when left out. graphql-armor's cost limit counted both of those as one row, so a large `first` passed as a variable slipped past the limit. Cost is now checked at execution, where variables are known

Because lists that left `first` out were priced as one row before, the same query can now cost much more; review each API's `maxCost` against its clients' operations before upgrading. `computeQueryCost` prices an operation the same way, for tests that keep client queries under their API's limit.
