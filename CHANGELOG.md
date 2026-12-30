# @omnidotdev/providers

## 0.46.0

### Minor Changes

- [#240](https://github.com/omnidotdev/providers/pull/240) [`f7a68f9`](https://github.com/omnidotdev/providers/commit/f7a68f97282ad2075044312c687df99d7485f63e) Thanks [@coopbri](https://github.com/coopbri)! - Add `EmailSuggestion`, a "Did you mean name@gmail.com?" line for email fields that spots common typos and fixes them in one tap. The check behind it, `suggestEmail`, is also available on its own from `@omnidotdev/providers/email`

## 0.45.0

### Minor Changes

- [#238](https://github.com/omnidotdev/providers/pull/238) [`08f82f6`](https://github.com/omnidotdev/providers/commit/08f82f6f5f19d6b1477c5b85103914019e8b656b) Thanks [@coopbri](https://github.com/coopbri)! - Adds an `under_review` outcome to the shared content check messages, a message for how each review ends, and a client that looks up a held image's review and collects it once approved. Products can hold an upload and publish it after approval instead of refusing it.

## 0.44.0

### Minor Changes

- [#236](https://github.com/omnidotdev/providers/pull/236) [`c14f979`](https://github.com/omnidotdev/providers/commit/c14f9798c673c25ead31d5a90890e4097a83e590) Thanks [@coopbri](https://github.com/coopbri)! - Adds `@omnidotdev/providers/deleted-identity`, which records deleted Gatekeeper accounts and stops a still-valid sign-in token from creating the account's user again.

## 0.43.0

### Minor Changes

- [#234](https://github.com/omnidotdev/providers/pull/234) [`c49769f`](https://github.com/omnidotdev/providers/commit/c49769f582ffb5362c2fc066aa8bc3f5a6d82698) Thanks [@coopbri](https://github.com/coopbri)! - Each referral code in the cookie now expires 30 days after its own click.

## 0.42.0

### Minor Changes

- [#232](https://github.com/omnidotdev/providers/pull/232) [`17399c8`](https://github.com/omnidotdev/providers/commit/17399c85c1a8c0b135b93f4dfc17bd37e9c73e6a) Thanks [@coopbri](https://github.com/coopbri)! - Referral cookies now keep the last few codes, so a site's own `ref` tag no longer replaces a partner's code, and a canonical email hash is available for self-referral checks.

## 0.41.0

### Minor Changes

- [#231](https://github.com/omnidotdev/providers/pull/231) [`2a61fd8`](https://github.com/omnidotdev/providers/commit/2a61fd82dcb3c9eaf26b7f6655c3ced30e669f30) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/referral`, the shared partner referral cookie helper: capture `?ref=` on a page, set the cookie from a server, and read it back at sign-up. Over HTTPS the cookie is now `SameSite=None`, so a referral survives sign-ins that return through a cross-site POST.

### Patch Changes

- [#229](https://github.com/omnidotdev/providers/pull/229) [`f9bc9e5`](https://github.com/omnidotdev/providers/commit/f9bc9e5694b9b5de262196fa3fb571e9f8840f77) Thanks [@coopbri](https://github.com/coopbri)! - `resolveUserEmail` also returns the user's display name when Gatekeeper sends it.

## 0.40.0

### Minor Changes

- [#225](https://github.com/omnidotdev/providers/pull/225) [`5361725`](https://github.com/omnidotdev/providers/commit/5361725e40284cfe2d79e7b02ccd9ec1d19e467b) Thanks [@coopbri](https://github.com/coopbri)! - Add shared content check codes and messages (`@omnidotdev/providers/content-check`), so every product tells people the same plain thing when it refuses an image, video, or text, or can't check it right now. Attachment screening now returns `content_refused` and `screening_unavailable` with that wording.

## 0.39.0

### Minor Changes

- [#221](https://github.com/omnidotdev/providers/pull/221) [`ac27e77`](https://github.com/omnidotdev/providers/commit/ac27e7717ea2bf0575e28978a0b1075f37976b3c) Thanks [@coopbri](https://github.com/coopbri)! - Add `NoRelationFiltersPlugin` and `createNoRelationFiltersPlugin` to `@omnidotdev/providers/graphql` to turn off GraphQL filters on related rows, with an optional whitelist, and `assertNoUnlistedRelationFilters` to `@omnidotdev/providers/graphql-surface` to fail tests when a schema exposes one that is not whitelisted. Relation filters skip an API's row scoping, so they could reveal rows a caller cannot otherwise read.

- [#224](https://github.com/omnidotdev/providers/pull/224) [`26a162b`](https://github.com/omnidotdev/providers/commit/26a162b1d7e34010270f33d7fcbb1cce774bade1) Thanks [@coopbri](https://github.com/coopbri)! - `createQueryLimitsPlugin` now refuses a GraphQL document over 1000 tokens while it is parsed, configurable with `maxTokens` and turned off with `maxTokens: false`. This stops an oversized document from tying up the server during validation, and `createArmorPlugins` now applies the same limit once instead of graphql-armor's own.

## 0.38.1

### Patch Changes

- [#220](https://github.com/omnidotdev/providers/pull/220) [`bed37b7`](https://github.com/omnidotdev/providers/commit/bed37b73ac4f2377a426eeba62d45c3af28a3604) Thanks [@coopbri](https://github.com/coopbri)! - The GraphQL query cost limit now prices each fragment once, so checking a request's cost stays fast however often its fragments are spread.

## 0.38.0

### Minor Changes

- [#219](https://github.com/omnidotdev/providers/pull/219) [`9496578`](https://github.com/omnidotdev/providers/commit/949657833235cc8ecd6030a32cddbd75b4e835a5) Thanks [@coopbri](https://github.com/coopbri)! - `createAccessTokenVerifier` and `resolveAccessToken` now accept only EdDSA-signed JWTs and split comma-separated audiences, and `log` mode leaves a token with an unavailable or unknown signing key to userinfo instead of refusing it. With `mode: "enforce"` and no `clientIds`, opaque access tokens are now refused unless `opaqueClients: "any"` is set, so set one of them when upgrading.

- [#214](https://github.com/omnidotdev/providers/pull/214) [`c361a61`](https://github.com/omnidotdev/providers/commit/c361a616122dd54a17eae9ba0664ca5a93aa0421) Thanks [@coopbri](https://github.com/coopbri)! - Breaking: `clientIp` and `clientIpKey` now read the right-most `x-forwarded-for` entry by default (`trustedProxyHops` defaults to 1, and `x-real-ip` is no longer read), `clientIpKey` counts an IPv6 client as its /64 and an IPv4-mapped address as IPv4 (new `rateLimitAddress`), and `identityKey` keys only on a required `verifiedSubject` (the subject the caller's auth layer checked, or `null`), falling back to the client IP. Rate limits can no longer be dodged by rewriting `x-forwarded-for`, rotating IPv6 addresses, or sending a forged token.

## 0.37.0

### Minor Changes

- [#215](https://github.com/omnidotdev/providers/pull/215) [`9415125`](https://github.com/omnidotdev/providers/commit/9415125c1d14cb4a0992035e65b4656e9577da3b) Thanks [@coopbri](https://github.com/coopbri)! - `resolveAccessToken` takes an `audience` and refuses JWT access tokens minted for other APIs, and treats an expired or invalid JWT as refused rather than as an outage. Calls without an audience keep working for now but log a warning, and a new `opaqueTokens` option lets an API refuse opaque tokens or accept only those issued to its own client.

- [#217](https://github.com/omnidotdev/providers/pull/217) [`b41b283`](https://github.com/omnidotdev/providers/commit/b41b2831dbf8df9e5ef39346bd3f88686a73f679) Thanks [@coopbri](https://github.com/coopbri)! - `createAccessTokenVerifier` can accept opaque access tokens only from an API's own sign-in clients (`clientIds`), has a `log` mode that records tokens it would refuse without refusing them, and rides out a brief signing key outage. It now refuses JWT access tokens with no expiry, and `resolveAccessToken` introspection requires the answer to name the API's own client.

### Patch Changes

- [#215](https://github.com/omnidotdev/providers/pull/215) [`9415125`](https://github.com/omnidotdev/providers/commit/9415125c1d14cb4a0992035e65b4656e9577da3b) Thanks [@coopbri](https://github.com/coopbri)! - `createAccessTokenVerifier` now reports an identity provider signing key outage as unavailable instead of as an invalid token, so a brief outage no longer signs people out.

## 0.36.0

### Minor Changes

- [#212](https://github.com/omnidotdev/providers/pull/212) [`25f3ace`](https://github.com/omnidotdev/providers/commit/25f3aceb1c110f7235cef27a1c5fdf271124b3ce) Thanks [@coopbri](https://github.com/coopbri)! - The Synapse client can now pass the signed-in user's Omni access token with each call, so the gateway can honor their "Help improve Omni's AI" choice.

## 0.35.0

### Minor Changes

- [#210](https://github.com/omnidotdev/providers/pull/210) [`c1ffe74`](https://github.com/omnidotdev/providers/commit/c1ffe74e8c5e3de8f2e363f6695942007839902e) Thanks [@coopbri](https://github.com/coopbri)! - Add `lowercaseRedirect` and `createLowercaseRedirect` to `@omnidotdev/providers/seo`, which send an address with capitals in its handle or slug segments to the lowercase form while leaving keys, IDs, the query string, and the fragment as sent.

## 0.34.0

### Minor Changes

- [#208](https://github.com/omnidotdev/providers/pull/208) [`3477257`](https://github.com/omnidotdev/providers/commit/347725754ba918c7212912003e342a990734a904) Thanks [@coopbri](https://github.com/coopbri)! - The included-allowance emails accept `inTrial`, so a workspace in a trial is told that usage past the allowance is not billed during the trial but still counts toward its spending limit.

## 0.33.1

### Patch Changes

- [#206](https://github.com/omnidotdev/providers/pull/206) [`1cced0c`](https://github.com/omnidotdev/providers/commit/1cced0cf8891ab5f7eb59dced264bdc806707907) Thanks [@coopbri](https://github.com/coopbri)! - Signing in to one Omni app no longer makes your other open Omni apps ask you to sign in again. An app now restores its sign-in only when it has actually ended.

## 0.33.0

### Minor Changes

- [#201](https://github.com/omnidotdev/providers/pull/201) [`755ea13`](https://github.com/omnidotdev/providers/commit/755ea13c1f416af35d408148cf8bd45c63828dfe) Thanks [@coopbri](https://github.com/coopbri)! - The included-allowance emails cover bandwidth too: `allowanceWarningTemplate` and `allowanceExhaustedTemplate` accept `allowance: "bandwidth"`.

- [#202](https://github.com/omnidotdev/providers/pull/202) [`3e623da`](https://github.com/omnidotdev/providers/commit/3e623dad0451c43aa6615a212ce59b75887fb47c) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/copy` with `pluralize` and `formatCount`, so a count shown to users always reads "1 visit" and "2 visits", never "1 visits".

- [#204](https://github.com/omnidotdev/providers/pull/204) [`47160b1`](https://github.com/omnidotdev/providers/commit/47160b129012a174fac72d8bdc704218e17a18eb) Thanks [@coopbri](https://github.com/coopbri)! - Provider factories now log a warning and fall back to a safe provider when their URL or other required config is missing, instead of throwing. Authorization fails closed and denies every permission check, and billing falls back to the free tier.

### Patch Changes

- [#205](https://github.com/omnidotdev/providers/pull/205) [`a866d38`](https://github.com/omnidotdev/providers/commit/a866d38510c053383df9b495cd45f979d0e0a2b7) Thanks [@coopbri](https://github.com/coopbri)! - The package no longer ships type declarations for its own test files.

## 0.32.0

### Minor Changes

- [#199](https://github.com/omnidotdev/providers/pull/199) [`667de9d`](https://github.com/omnidotdev/providers/commit/667de9d9bb2570d5d1dbab98712ebdaaed3996da) Thanks [@coopbri](https://github.com/coopbri)! - The sitemap and robots handlers no longer need the site's address up front. A sitemap without an `origin` builds its links from the address the request came in on, and robots.txt can name its sitemap as `/sitemap.xml`, written out in full for whichever host is asking. An app whose base URL lives only in an env still points crawlers home.

## 0.31.0

### Minor Changes

- [#197](https://github.com/omnidotdev/providers/pull/197) [`1637bfc`](https://github.com/omnidotdev/providers/commit/1637bfc31884ba6e0267d65f9cf2c319af69e705) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/net`, a server-only `safeFetch` for URLs that users supply, with `checkUrl` and `assertPublicHost` for code that only validates a URL, plus `isPublicAddress`, `pinnedLookup`, and a `SafeFetchError` whose typed `code` and plain message are safe to show. The socket dials only the address that was checked, so a name that answers public once and private the next time gets nowhere, and each redirect is checked again at its own door. A link aimed at cloud metadata or a cluster service stops at the gate with a plain message.

- [#196](https://github.com/omnidotdev/providers/pull/196) [`f627517`](https://github.com/omnidotdev/providers/commit/f627517232aa612dbb02b18481e1aab148be4e24) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/seo`, so every Omni web app serves `robots.txt`, `/sitemap.xml`, and its JSON-LD from one shared, tested source instead of a hand-written copy. A sitemap that cannot reach its feed answers 503 and asks crawlers to come back later, rather than telling them every page is gone, and a bio that says `</script>` stays a bio. Billing gains `tierFromEntitlements` to read a workspace's plan, and the account links gain `hubPrivacyUrl`, the one door to a user's data download and account deletion.

## 0.30.0

### Minor Changes

- [#194](https://github.com/omnidotdev/providers/pull/194) [`96ad846`](https://github.com/omnidotdev/providers/commit/96ad8460772a82839654b29cb577530f0c207517) Thanks [@coopbri](https://github.com/coopbri)! - Add `safeReturnPath`, `validateReturnSearch`, and `RETURN_PATH_PARAM` to `@omnidotdev/providers/react` so every app can send a signed-out visitor back to the page they asked for after sign-in (`?redirect=/path`), honoring only same-origin paths.

## 0.29.0

### Minor Changes

- [#191](https://github.com/omnidotdev/providers/pull/191) [`5c38473`](https://github.com/omnidotdev/providers/commit/5c38473e37d4e534d0229abf8a67d103c350ca5e) Thanks [@coopbri](https://github.com/coopbri)! - `createModerator` takes an optional `apiKey`, sent to Say Less in the `x-api-key` header. Say Less is moving to required API keys, so a service that moderates text should pass its key (`SAY_LESS_API_KEY`) before keyless requests are turned off

- [#193](https://github.com/omnidotdev/providers/pull/193) [`3a355fd`](https://github.com/omnidotdev/providers/commit/3a355fdb354690c859909637ae614789bdd944d2) Thanks [@coopbri](https://github.com/coopbri)! - Share calls can name the signed-in user instead of forwarding their token: pass `actingUserId` and the Warden provider sends it with its service key, and Warden still checks that user is an admin. A token minted for a product's own API was refused by Warden, so sharing never loaded

## 0.28.0

### Minor Changes

- [#190](https://github.com/omnidotdev/providers/pull/190) [`6074b5b`](https://github.com/omnidotdev/providers/commit/6074b5b65121934bf2b9a0f806b9b8eae4edc0e8) Thanks [@coopbri](https://github.com/coopbri)! - Share one resource with a person instead of adding them to the whole workspace. The Warden authz provider gains `grantShare`, `revokeShare` and `listShares`, which call Warden's share routes with the signed-in user's token so Warden only lets an admin of the resource share it, and `listObjects`, which returns the ids of the resources of a type a user can reach (for "Shared with you" lists). Grants can expire. `WARDEN_RELATIONS` gains `keystone_site` (`admin`, `editor`, `viewer`), the first shareable type, and `WARDEN_SHAREABLE_TYPES` and `WARDEN_SHARE_RELATIONS` name what can be shared. Permission checks now send the current time, which an expiring grant needs to be honored until it ends

### Patch Changes

- [#187](https://github.com/omnidotdev/providers/pull/187) [`c49fd80`](https://github.com/omnidotdev/providers/commit/c49fd807f885cf75665a89dfe77abf5b7ab3e61e) Thanks [@coopbri](https://github.com/coopbri)! - Correct the `trialPeriodDays` checkout docs: Aether ignores the value and always takes the trial length from the product's catalog tier

## 0.27.1

### Patch Changes

- [#185](https://github.com/omnidotdev/providers/pull/185) [`b3c5a76`](https://github.com/omnidotdev/providers/commit/b3c5a762a3601f814d1748e94411cf609434b551) Thanks [@coopbri](https://github.com/coopbri)! - `redactSessionToken` loads `better-auth/api` by a literal `import()` again, so an app's server bundler includes it. Since 0.25.3 the non-literal specifier left it out of app bundles, and an app image that ships only its bundle failed every `/get-session` call (`Cannot find package 'better-auth'`), so signing in appeared to do nothing. A service that bundles its server without better-auth installed should mark `better-auth` external in its bundler.

## 0.27.0

### Minor Changes

- [#183](https://github.com/omnidotdev/providers/pull/183) [`3d0e977`](https://github.com/omnidotdev/providers/commit/3d0e977970d1740dc89657375078c5047d729733) Thanks [@coopbri](https://github.com/coopbri)! - Apps notice a sign-in that ended and restore it instead of showing empty pages.
  - `getAuth` now reports `authStatus` (`active`, `degraded`, or `ended`). When the identity provider refuses the access token (userinfo 401, for example after a sign-out elsewhere), the session comes back `ended` with no access token and no organizations, instead of looking signed in with no workspaces. A failed refresh stays `degraded`, so a refresh race still never signs anyone out.
  - `getAuth` also returns `idpSessionHash`, a fingerprint of the identity provider session the app's tokens belong to (from the ID token's `sid`).
  - `useIdentitySync` takes `authStatus`, `idpSessionHash`, and optional `recheck`/`onRestore`. It restores a degraded or ended sign-in once, notices a replaced identity provider session for the same account, and returns `{ recovery, signInAgain }` so the app can render `SessionRecoveryNotice` (a short wait, or a "Sign in again" prompt when restoring did not help) instead of an empty page. A restore that already ran and failed prompts rather than redirecting again.
  - Every sign-in and sign-out the hook runs on its own is coordinated across the app's tabs: one tab redirects and the others reload when it completes, so tabs no longer overwrite each other's sign-in state (`state_mismatch`). `startSignInOnce` gives a sign-in page that redirects on load the same guarantee.
  - The organization hydrator's `hydrate` takes an `onRejected` callback, and userinfo errors are `UserInfoError`s carrying the HTTP `status` (`isAccessTokenRejected` checks for a refused token).

## 0.26.0

### Minor Changes

- [#177](https://github.com/omnidotdev/providers/pull/177) [`ae29d51`](https://github.com/omnidotdev/providers/commit/ae29d5143292c273b27f89dca482810c1daf55f8) Thanks [@coopbri](https://github.com/coopbri)! - Vortex subscriptions returned from list and create carry a masked `targetHint` instead of `targetUrl`, matching Vortex now storing target URLs encrypted

- [#179](https://github.com/omnidotdev/providers/pull/179) [`296defc`](https://github.com/omnidotdev/providers/commit/296defc665918eeb0349c82e509ad8cc1d232358) Thanks [@coopbri](https://github.com/coopbri)! - The Synapse client can now drive an agent loop with tools. Pass `tools` (`name`, `description`, `input_schema`) to `messages()` and the model decides whether to call one (`tool_choice` is always `auto`, since current models reject a forced choice). Each result now carries `content`, the response's text and `tool_use` blocks in order, next to the existing `text`, `stopReason`, `usage`, and `chargeIds`. When `stopReason` is `tool_use`, run the tools, then call again with `{ role: "assistant", content: result.content }` followed by a user turn of `tool_result` blocks. `SynapseMessage` accepts these `tool_use` and `tool_result` blocks, and new types `SynapseTool`, `SynapseToolUseBlock`, `SynapseToolResultBlock`, `SynapseMessageBlock`, and `SynapseResponseBlock` describe them.

  A user turn holding several tool results is sent as one turn per result, because the gateway keeps only one result per turn; the model still sees a single turn. A tool result's `content` must be a string, and the gateway does not yet pass `is_error` on to the model, so a failed call should say so in its text. Text-only calls send exactly the same request as before.

## 0.25.3

### Patch Changes

- [`1abf065`](https://github.com/omnidotdev/providers/commit/1abf065eaf0adfbaa0e0bcb14d6e100e15c319cb) Thanks [@coopbri](https://github.com/coopbri)! - A service that bundles its server with `bun build` and does not install better-auth builds again: `redactSessionToken` loads `better-auth/api` through a non-literal specifier, so the bundler no longer tries to resolve the optional peer at build time.

## 0.25.2

### Patch Changes

- [#173](https://github.com/omnidotdev/providers/pull/173) [`0ba40cb`](https://github.com/omnidotdev/providers/commit/0ba40cbe6d593d8c5120f50b3a0f2cc915d91e4a) Thanks [@coopbri](https://github.com/coopbri)! - A request refused by the query limits plugin (page size or cost) now answers HTTP 400 instead of 200, so clients and proxies treat it as a client error and do not retry it.

## 0.25.1

### Patch Changes

- [#171](https://github.com/omnidotdev/providers/pull/171) [`69505de`](https://github.com/omnidotdev/providers/commit/69505de090f79649be874543387fe07751431186) Thanks [@coopbri](https://github.com/coopbri)! - `fetchPublicCatalog` reads omni-api's catalog a page of 100 at a time, following `pageInfo` through any list longer than a page, instead of asking for up to 200 products and 1000 product links in one request. omni-api is moving to a 100-row page limit; the old query would have been refused. Nested lists (deployment methods, link relations) ask for up to 20.

## 0.25.0

### Minor Changes

- [#169](https://github.com/omnidotdev/providers/pull/169) [`2d072f5`](https://github.com/omnidotdev/providers/commit/2d072f544d0a13c64eaa092fc96cbd1062d3b68e) Thanks [@coopbri](https://github.com/coopbri)! - `@omnidotdev/providers/graphql-cost` also exports `createQueryLimitsPlugin`, so a GraphQL server whose Postgraphile predates the utilities the `graphql` entry loads (or that does not have graphile-export installed) can adopt the page size and cost limits.

## 0.24.0

### Minor Changes

- [#167](https://github.com/omnidotdev/providers/pull/167) [`b213387`](https://github.com/omnidotdev/providers/commit/b2133878aa584f38862cd94a0ab2fa48638a6909) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/graphql-cost`, exporting `computeQueryCost` and `DEFAULT_MAX_PAGE_SIZE` on their own, so an app's query cost test can price its operations the way its API does without loading the server packages (Postgraphile, graphile-export) the `graphql` entry needs.

## 0.23.1

### Patch Changes

- [#165](https://github.com/omnidotdev/providers/pull/165) [`a3bca12`](https://github.com/omnidotdev/providers/commit/a3bca120c929fbfa852a7d92cad076c62ef2a418) Thanks [@coopbri](https://github.com/coopbri)! - The query cost limit no longer multiplies a list selecting only its `totalCount` or `pageInfo` by the page size: Postgres counts those rows without returning them, so a count-only connection costs the same as a single object.

## 0.23.0

### Minor Changes

- [#163](https://github.com/omnidotdev/providers/pull/163) [`17796e8`](https://github.com/omnidotdev/providers/commit/17796e823f34141a24832af0aa3b63c5537b2aed) Thanks [@coopbri](https://github.com/coopbri)! - GraphQL list fields now have a page size limit, and the query cost limit prices lists at the rows they read. `createArmorPlugins` includes a new query limits plugin (also exported on its own as `createQueryLimitsPlugin`) that:
  - refuses a `first` or `last` over 100 (set `maxPageSize` to change it), whether written inline or passed as a variable; fetch more a page at a time with `after: pageInfo.endCursor`
  - gives a paginated field queried with neither `first` nor `last` a default page size (`defaultPageSize`, the max page size unless set), so a query that leaves pagination out can no longer read a whole table
  - prices each list at the rows it reads: the `first`/`last` sent in the variables, or the default page size when left out. graphql-armor's cost limit counted both of those as one row, so a large `first` passed as a variable slipped past the limit. Cost is now checked at execution, where variables are known

  Because lists that left `first` out were priced as one row before, the same query can now cost much more; review each API's `maxCost` against its clients' operations before upgrading. `computeQueryCost` prices an operation the same way, for tests that keep client queries under their API's limit.

## 0.22.5

### Patch Changes

- [#161](https://github.com/omnidotdev/providers/pull/161) [`eada960`](https://github.com/omnidotdev/providers/commit/eada960069a0ee29d0811b3ccc75615caff7ea3c) Thanks [@coopbri](https://github.com/coopbri)! - GraphQL queries refused by the armor limits now get the readable limit error in services that bundle their server with `bun build` too (v0.22.4 fixed it only for unbundled servers): the graphql entry bundles graphql-armor's ESM build, so it imports graphql statically and the service's bundler resolves it to the same copy as its GraphQL server.

## 0.22.4

### Patch Changes

- [#159](https://github.com/omnidotdev/providers/pull/159) [`15e766c`](https://github.com/omnidotdev/providers/commit/15e766c5f61105c31b73619340be0df85b960f74) Thanks [@coopbri](https://github.com/coopbri)! - GraphQL queries refused by the armor cost, depth or token limits now get the readable limit error instead of a 500 "Unexpected error": the graphql entry uses the service's own graphql copy instead of bundling one. A missing or malformed `maxCost` (NaN when the env var is unset) now falls back to a default cost limit of 1000 instead of disabling the limit.

## 0.22.3

### Patch Changes

- [#157](https://github.com/omnidotdev/providers/pull/157) [`e092fcc`](https://github.com/omnidotdev/providers/commit/e092fcca4a21219032a1d6939c779874cbac56b6) Thanks [@coopbri](https://github.com/coopbri)! - `createArmorPlugins` no longer rejects GraphQL queries as too expensive or too deep just for being written with fragments: a fragment spread now counts the same as the fields it selects, at the depth they sit

## 0.22.2

### Patch Changes

- [#155](https://github.com/omnidotdev/providers/pull/155) [`9b5fee8`](https://github.com/omnidotdev/providers/commit/9b5fee85cd75092d0ff8d5aba875122fb55143f4) Thanks [@coopbri](https://github.com/coopbri)! - Export `createAccessTokenVerifier` (with `AuthenticationError`, `createAuthQueryClient`, `createGetOrganizationClaimsFromCache`, `extractBearerToken`, `ACCESS_TOKEN_ERROR` and `isJwtFormat`) from the package root and `@omnidotdev/providers/auth` too, so APIs on an older PostGraphile (which cannot load the graphql entry's schema plugins) and plain REST routes can use the shared token check. Each built entry bundles its own copy, so import the verifier and `AuthenticationError` from the same entry for `instanceof` to hold

## 0.22.1

### Patch Changes

- [#153](https://github.com/omnidotdev/providers/pull/153) [`cfb1f10`](https://github.com/omnidotdev/providers/commit/cfb1f10e8bb06d28705de612cad23e55fa1db6ce) Thanks [@coopbri](https://github.com/coopbri)! - `createAccessTokenVerifier` now follows the fleet's userinfo outage policy: only a 5xx, a 429 or a network error counts as userinfo being unavailable (any other failure is a refusal), the last verified claims are served for at most 5 minutes during an outage with a warning logged, and a refused token's cached claims are dropped so a later outage cannot bring them back

## 0.22.0

### Minor Changes

- [#151](https://github.com/omnidotdev/providers/pull/151) [`1b595a8`](https://github.com/omnidotdev/providers/commit/1b595a8e802e3898ddb339d71519b796e08e4705) Thanks [@coopbri](https://github.com/coopbri)! - Add `createAccessTokenVerifier` to `@omnidotdev/providers/graphql`, the shared bearer-token check for APIs. A JWT access token must carry a valid signature, the expected issuer, one of the API's accepted audiences (its registered resource) and a `scope` claim, so ID tokens and tokens minted for another API are refused. Every token, JWT or opaque, is then validated by Gatekeeper's userinfo with the 30-second cache, and the last good claims ride out a brief userinfo outage (a refusal is never papered over)

## 0.21.0

### Minor Changes

- [#149](https://github.com/omnidotdev/providers/pull/149) [`cfd763a`](https://github.com/omnidotdev/providers/commit/cfd763a1dacea52776e304a29686ec7321ebc682) Thanks [@coopbri](https://github.com/coopbri)! - `createModerator` results now carry `unavailable: true` when Say Less could not be asked or understood, so a caller can show "try again" for an outage instead of the content-refused message. A reply without a boolean `result.flagged` now counts as an outage (honoring `failClosed`) instead of passing as clean

## 0.20.0

### Minor Changes

- [#147](https://github.com/omnidotdev/providers/pull/147) [`2d2ef1d`](https://github.com/omnidotdev/providers/commit/2d2ef1d45211ed046d065299d415d33f8cdbca7e) Thanks [@coopbri](https://github.com/coopbri)! - `GatekeeperOrgClient` takes an optional `forwarder` (the app's OAuth client id and secret, plus a getter for the current request's client IP) and passes the end user's IP on to Gatekeeper with every user call, so Gatekeeper's per-IP limits count each user instead of the app's server. `gatekeeperForwardingHeaders` builds the same headers for an app's own Gatekeeper calls

## 0.19.0

### Minor Changes

- [#146](https://github.com/omnidotdev/providers/pull/146) [`80ec927`](https://github.com/omnidotdev/providers/commit/80ec9278451a4b7106646439898c1e9b64055d70) Thanks [@coopbri](https://github.com/coopbri)! - Managed AI sign-in (`createManagedAiAuth`) now asks for offline access and renews itself with its refresh token when the access token runs out, instead of sending the person back through sign-in. Only a refused refresh token (`invalid_grant`) ends the sign-in: a network or server error is retried once shortly after (set the wait with `refreshRetryMs`), an unexpired access token keeps working meanwhile, and the sign-in is kept for the next try. Signing out also revokes the refresh token. The refresh token is kept in the same store as the access token, and a renewal that does not rotate it keeps the old one

- [#142](https://github.com/omnidotdev/providers/pull/142) [`9db957c`](https://github.com/omnidotdev/providers/commit/9db957ca7f00c05b738e7fdb8795eda45ecfd344) Thanks [@coopbri](https://github.com/coopbri)! - `billing.invalidateCache(entityType, entityId)` now returns how many live cached entitlement entries it removed (`0` on the noop provider), so a receiver can log and prove that an entitlement event actually cleared a cached plan. Callers that ignore the return value are unaffected.

### Patch Changes

- [#144](https://github.com/omnidotdev/providers/pull/144) [`002fdd9`](https://github.com/omnidotdev/providers/commit/002fdd943cdcd9a4484897e10bbfdda32c707b68) Thanks [@coopbri](https://github.com/coopbri)! - `createAuthQueryClient` now reuses a token's userinfo claims for at most 30 seconds and drops them after a minute, so an API that reads through it with `fetchQuery` stops accepting a signed-out or expired token within 30 seconds. Read through `fetchQuery`, not `ensureQueryData`: on a server, `ensureQueryData` serves the cached claims until the process restarts

- [#145](https://github.com/omnidotdev/providers/pull/145) [`2ad2483`](https://github.com/omnidotdev/providers/commit/2ad2483eb0e774b4f5edd0a9f3c13e3d67a821c1) Thanks [@coopbri](https://github.com/coopbri)! - `ensureFreshAccessToken` retries a token fetch that fails with Better Auth's generic `FAILED_TO_GET_ACCESS_TOKEN` twice (after 300 ms and 1.2 s) before rethrowing it, so a passing network or identity provider error is no longer read as a dead refresh token by apps that sign out on `isInvalidGrant`. Pass `retryDelaysMs` to change or disable the waits

## 0.18.0

### Minor Changes

- [#139](https://github.com/omnidotdev/providers/pull/139) [`58d8d45`](https://github.com/omnidotdev/providers/commit/58d8d45ad500209a09ae85e5f508b3ca67568145) Thanks [@coopbri](https://github.com/coopbri)! - `syncBrandKit` now also writes native app icons from a product's logo kit: `app-icon-1024.png` (opaque, for Tauri and Expo app icons), plus the Android adaptive icon layers `adaptive-foreground-1024.png` and `adaptive-monochrome-1024.png`, and records the tile color in `brand.json` as `appIconBackground`. `ProductLogo` gains the matching optional `appIcon` and `adaptive` fields

- [#140](https://github.com/omnidotdev/providers/pull/140) [`7ce96da`](https://github.com/omnidotdev/providers/commit/7ce96da0a93caf18f134893a523650a30656dc9d) Thanks [@coopbri](https://github.com/coopbri)! - `sendEmail` now accepts an optional `category` (for example `fractal.service-alerts`), so people can unsubscribe from one kind of email without losing the rest. Herald skips a recipient who unsubscribed from the category, adds one-click unsubscribe headers for it, and puts each recipient's own unsubscribe link in a link whose `href` is `{{unsubscribeUrl}}` (or where the placeholder stands alone in a plain-text body), or adds one at the end. The placeholder is filled only there.

  For a categorized send, the result lists each recipient's outcome in `recipients` (`sent` with its `messageId` and `unsubscribeUrl`, or `skipped` with its `reason`), sets `skipped` when nothing was sent because every recipient had unsubscribed, and carries `unsubscribeUrl` when there was a single recipient. A skip is not a failure, so `success` stays true and the send is not retried. A categorized send can't have `cc` or `bcc`, since each person gets their own link. Sends without a category are unchanged.

- [#141](https://github.com/omnidotdev/providers/pull/141) [`ca1d8a6`](https://github.com/omnidotdev/providers/commit/ca1d8a660feed5632da554afaef4c13e2f06939d) Thanks [@coopbri](https://github.com/coopbri)! - Add `productLifecycleBadge` and `NEW_PRODUCT_WINDOW_DAYS`: one shared rule for when a catalog product is badged "New" (released in the last 30 days) or "Coming soon", so every surface badges products the same way

### Patch Changes

- [#137](https://github.com/omnidotdev/providers/pull/137) [`dbd1ee5`](https://github.com/omnidotdev/providers/commit/dbd1ee59e8e91708f6b58ab9af400b3d81a61804) Thanks [@coopbri](https://github.com/coopbri)! - The Synapse client's documented example model is now Claude Sonnet 5.5, replacing Claude Sonnet 4.5, which its provider retired on 2026-11-30

## 0.17.2

### Patch Changes

- [#135](https://github.com/omnidotdev/providers/pull/135) [`3afbc88`](https://github.com/omnidotdev/providers/commit/3afbc88e4eb9e014ce96230a250416231b30ffcb) Thanks [@coopbri](https://github.com/coopbri)! - Importing `@omnidotdev/providers/auth` no longer requires better-auth: `redactSessionToken` loads it on first use, so services that do not use better-auth can import the auth entry without crashing. better-auth stays an optional peer dependency.

## 0.17.1

### Patch Changes

- [#133](https://github.com/omnidotdev/providers/pull/133) [`5ae9681`](https://github.com/omnidotdev/providers/commit/5ae9681b4e5cda476823801a0fde11a3a90f8473) Thanks [@coopbri](https://github.com/coopbri)! - `isWithinLimit` no longer treats an entitlement value that is not a limit (garbled text, a negative number other than -1, a boolean) as unlimited; it falls back to the tier default. `-1`, `"-1"` and `"unlimited"` still mean no limit.

## 0.17.0

### Minor Changes

- [#131](https://github.com/omnidotdev/providers/pull/131) [`57f8849`](https://github.com/omnidotdev/providers/commit/57f884992d3944f10e45ebdbae7f692f52507420) Thanks [@coopbri](https://github.com/coopbri)! - `Entitlement.value` and `checkEntitlement` are now typed as `EntitlementValue` (`string | number | boolean | null`), matching what Aether sends: limits and flags arrive as JSON numbers, only `tier` as a string. Code that called string methods on a value (for example `.trim()`) now fails to compile instead of throwing at runtime, so read values by type. `isWithinLimit` enforces an explicit numeric `0` instead of falling back to the tier default, and reads a non-string tier as `free`.

## 0.16.0

### Minor Changes

- [#129](https://github.com/omnidotdev/providers/pull/129) [`1059f05`](https://github.com/omnidotdev/providers/commit/1059f0520003b7afc05ea0da55e06d065e576076) Thanks [@coopbri](https://github.com/coopbri)! - `submitApplication` now carries the applicant's Gatekeeper id as `identityProviderId` when you pass it, so Bifrost can auto-approve Omni staff applications. Register `applicationSubmittedSchemaRegistrations` (version 1 plus a backward compatible version 2 that accepts the field) to validate it. Staff gates in enforce mode no longer need a legacy decision: `legacyAllowed` is optional and defaults to false, so an enforcing gate calls `isStaff({ userId })` (a shadow-mode gate that omits it denies everyone).

## 0.15.0

### Minor Changes

- [#127](https://github.com/omnidotdev/providers/pull/127) [`a312e0e`](https://github.com/omnidotdev/providers/commit/a312e0eb62f8254eb165a87a074401685d3ce0c1) Thanks [@coopbri](https://github.com/coopbri)! - Add product logos to the public catalog. `PublicProduct.logo` carries each product's logo kit (vector mark, PNG sizes, favicon, app icons; fall back to the emoji `icon` when absent), and the new `@omnidotdev/providers/brand-sync` entry's `syncBrandKit(productId)` pulls a product's kit into its repo (`public/brand/`) so apps never keep their own logo copies, and `toBrandTokens(product)` turns a catalog product into a W3C design-token brand kit (brand color plus logo kit) for tools like Aura

## 0.14.0

### Minor Changes

- [#125](https://github.com/omnidotdev/providers/pull/125) [`7861777`](https://github.com/omnidotdev/providers/commit/7861777c2fcf22ab1925a253b50a54e7bbc3c0eb) Thanks [@coopbri](https://github.com/coopbri)! - `createStaffGate` now checks its configuration when it is created. A gate with no `authz` provider and no `apiUrl` or a blank `serviceKey` logs a `staff list not configured` error once (naming the missing settings, never their values) and, in enforce mode, throws so the service fails to start instead of denying every staff check. Shadow gates keep the legacy decision. Gates expose a new `configured` flag

## 0.13.3

### Patch Changes

- [#123](https://github.com/omnidotdev/providers/pull/123) [`e793f5e`](https://github.com/omnidotdev/providers/commit/e793f5e8d08e87fcea16ab6c3fdfe657c71db252) Thanks [@coopbri](https://github.com/coopbri)! - Billing emails now match what actually happens and carry a plain-text part:
  - The trial-ended email no longer promises the data is kept safe. It says the paid features are off until a card is added, that adding a card resumes the plan, and that a workspace left without a plan may be deleted later after warning emails, linking "choose a plan" and the Terms of Service. `graceDays` is deprecated and ignored, since the schedule lives in the Terms.
  - The subscription-canceled email says "You keep access until {date}" only when `accessEndsAt` is still ahead; when it has passed, or is not given, it says the plan has ended.
  - The payment-failed email says plainly that the plan's paid features are off until a payment goes through, and links "Update your payment method".
  - The renewal reminder no longer quotes an amount: it links "Review your plan" instead. `amount` is deprecated and ignored.
  - Every billing email footer now has "Questions? Email support@omni.dev" as a mailto link.
  - Every template returns a `text` part listing each linked URL (new `htmlToText` export), and email params take an optional `text` alternative that the Herald provider sends alongside an HTML body.
  - The unpaid workspace deletion warning takes an optional `selfServeUrl` that links its self-serve copy instructions.

## 0.13.2

### Patch Changes

- [#121](https://github.com/omnidotdev/providers/pull/121) [`9ada0f3`](https://github.com/omnidotdev/providers/commit/9ada0f3c35ff0720222890e21fda2e87b19c918f) Thanks [@coopbri](https://github.com/coopbri)! - Billing emails no longer tell the reader to visit their billing settings without a link: the footer now appears only when a billing URL is passed. `subscriptionCanceledTemplate` takes an optional `manageBillingUrl` that links its footer (still no resubscribe button). The credits-used-up email now says metered services are paused and resume at the next period or on a paid plan, with a "Choose a plan" button, instead of promising they keep running once a card is added.

## 0.13.1

### Patch Changes

- [#119](https://github.com/omnidotdev/providers/pull/119) [`08c9215`](https://github.com/omnidotdev/providers/commit/08c92150209fa495e553b08b25ad4808c96b35e8) Thanks [@coopbri](https://github.com/coopbri)! - Staff gate log lines now keep their real severity (`warn` for a shadow mismatch, `error` for an enforce failure) and report the checked tier as `staffLevel`. The shared logger also no longer lets a caller's data overwrite `level`, `module` or `message`.

## 0.13.0

### Minor Changes

- [#117](https://github.com/omnidotdev/providers/pull/117) [`acc6ffa`](https://github.com/omnidotdev/providers/commit/acc6ffa22de689f249c3ed36adaa4199299ef885) Thanks [@coopbri](https://github.com/coopbri)! - Add `createStaffGate`, a gate backed by the single Omni staff list in Warden (`platform:omni#staff`, with `platform:omni#admin` for super-admins), so products stop trusting an email domain to decide who is staff. Pass the Warden `apiUrl` and `serviceKey` and the gate builds its own provider, so staff checks never trip the circuit breaker a service's other permission checks share. In `shadow` mode (the default) a gate keeps its existing decision, compares it to the staff list in the background, and logs any difference (once per user per 10 minutes, never an email) without adding latency. In `enforce` mode the staff list alone decides and fails closed when Warden is unreachable, unconfigured or gives a malformed answer. `staffGateModeFromEnv` reads the mode from an env value (only `enforce` enforces). `WARDEN_RELATIONS` gains the `platform` type (`admin`, `staff`).

## 0.12.0

### Minor Changes

- [#115](https://github.com/omnidotdev/providers/pull/115) [`7af23ce`](https://github.com/omnidotdev/providers/commit/7af23ce779cd67b3b07d47d34a7962b36b08d86c) Thanks [@coopbri](https://github.com/coopbri)! - `unpaidWorkspaceDeletionTemplate` takes an optional `selfServeCopy`, how to get a copy of the data without asking support (e.g. downloading database backups), shown ahead of the support address

## 0.11.0

### Minor Changes

- [#113](https://github.com/omnidotdev/providers/pull/113) [`4c1eec8`](https://github.com/omnidotdev/providers/commit/4c1eec8ddf2f43c8ac3a1b767fa7d33e08e8aaf6) Thanks [@coopbri](https://github.com/coopbri)! - Add `unpaidWorkspaceDeletionTemplate` to `billing-emails`: the warning sent a week and a day before a workspace paused for having no plan is deleted, with a primary and a secondary plan choice, how to get a copy of the data, and how long support can restore it after deletion

## 0.10.0

### Minor Changes

- [#111](https://github.com/omnidotdev/providers/pull/111) [`115fae4`](https://github.com/omnidotdev/providers/commit/115fae4cd5ecbef0269f7a2bcfbed6fc9a61eeea) Thanks [@coopbri](https://github.com/coopbri)! - Add low-credit and included-allowance billing emails

  `billing-emails` gains `creditBalanceLowTemplate` (the shared credit balance is running low, shown in credits, with a Buy credits link; a separate "out of credits" variant at zero), and `allowanceWarningTemplate` / `allowanceExhaustedTemplate` for a plan's included monthly AI usage, requests, or emails: each says what happens when the allowance runs out (the feature pauses, or usage past it is billed as overage, pausing at a spending limit when the account has one) and links to upgrading the plan.

## 0.9.0

### Minor Changes

- [#109](https://github.com/omnidotdev/providers/pull/109) [`c3dd433`](https://github.com/omnidotdev/providers/commit/c3dd433c9688bb4310616ca7412a1cc4411764ae) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/attachments`, the server side of chat attachments shared by every Omni chat product. `prepareAttachments` runs the whole check in one call: images and files are validated by their bytes (PNG, JPEG, WebP, GIF; PDF, plain text, Markdown, CSV) against shared limits (3 per message, 2 MB per image, 5 MB and 30 pages per PDF, 200 KB per text file), images are screened through See Less and refused on anything but an explicit allow (an outage or missing config in production refuses too), image metadata (EXIF, XMP, text chunks; a rotated photo keeps its orientation) is removed, and each file's text is read for the model. The pieces (`parseImages`, `parseDocuments`, `screenImages`, `checkImage`, `stripImageMetadata`, `imageSize`, `readDocuments`, `readPdfText`, `attachedFileBlocks`) are exported for products that run them in their own order. PDF text needs `unpdf`, a new optional peer

## 0.8.1

### Patch Changes

- [#107](https://github.com/omnidotdev/providers/pull/107) [`e73b558`](https://github.com/omnidotdev/providers/commit/e73b558fe1f8b13506c363b8cbd56b18349e3afb) Thanks [@coopbri](https://github.com/coopbri)! - `createOmniOAuthConfig` now points `userInfoUrl` at Gatekeeper's `/oauth2/userinfo` (the endpoint its discovery document advertises). The old `/userinfo` path returned 404, which only went unnoticed because sign-in reads the user from the ID token first

## 0.8.0

### Minor Changes

- [#105](https://github.com/omnidotdev/providers/pull/105) [`d999a3a`](https://github.com/omnidotdev/providers/commit/d999a3adc25ed41472cfe67653b9871ab3c2b530) Thanks [@coopbri](https://github.com/coopbri)! - Account switching and sign-out helpers for apps with more than one Omni account on a browser:
  - `useRememberedAccounts({ authBaseUrl })` (plus `fetchRememberedAccounts` and `otherRememberedAccounts`) in `providers/react` lists the accounts signed in on the browser for an account menu, from the identity provider's `GET /api/session/accounts`
  - `switchAccountParams(loginHint?)` in `providers/auth` builds the sign-in parameters to switch accounts: the account picker, or straight to a remembered account by its handle
  - `buildIdpLogoutUrl` takes `accounts: "current" | "all"` to sign out of only the app's account or of every account on the browser
  - The account hub link helpers (`accountUrl`, `workspacesUrl`, `hubPlanUrl`, `hubManageUrl`, `hubCreditsUrl`, `hubInvoicesUrl`) take `loginHint`, the linking app's account subject, so the hub opens as the same account

## 0.7.0

### Minor Changes

- [#103](https://github.com/omnidotdev/providers/pull/103) [`5fa4730`](https://github.com/omnidotdev/providers/commit/5fa4730ad8217b1916c5f8b1862d13a3dd06a57a) Thanks [@coopbri](https://github.com/coopbri)! - Add `redactSessionToken()` (from `@omnidotdev/providers/auth`), a Better Auth plugin that drops the session token from `/get-session` responses so page scripts can never read it. `better-auth` is now an optional peer of the auth entry

## 0.6.0

### Minor Changes

- [#101](https://github.com/omnidotdev/providers/pull/101) [`bb7d032`](https://github.com/omnidotdev/providers/commit/bb7d032bd9e1cad19df2724aa632417f1fd10c34) Thanks [@coopbri](https://github.com/coopbri)! - Add `generateLqip` (from `@omnidotdev/providers/media-server`): makes a tiny webp data URI from uploaded image bytes, for blur-up loading with thornberry `Image`'s `lqip`. It is best-effort (null when `sharp`, an optional peer, is missing or the bytes are not an image), so an upload never fails over its placeholder

### Patch Changes

- [#99](https://github.com/omnidotdev/providers/pull/99) [`af47712`](https://github.com/omnidotdev/providers/commit/af47712c253d3912ecb93189e5356f4644c1dd6c) Thanks [@coopbri](https://github.com/coopbri)! - `createGetAuth` no longer returns the session token, IP address, or user agent in `session`. Apps pass this result to the browser, and the token is the value of the httpOnly session cookie

## 0.5.0

### Minor Changes

- [#97](https://github.com/omnidotdev/providers/pull/97) [`4f8197f`](https://github.com/omnidotdev/providers/commit/4f8197f1b2bf90d0d5bea774ced266dfecba7918) Thanks [@coopbri](https://github.com/coopbri)! - Add `useIdentitySync` (from `@omnidotdev/providers/react`), which keeps an app signed in as the same account as the identity provider: when the browser has switched accounts or signed out in another app, it calls the app's `onSwitched` or `onSignedOut` once. Network errors and outages never sign anyone out

## 0.4.1

### Patch Changes

- [#95](https://github.com/omnidotdev/providers/pull/95) [`76affdd`](https://github.com/omnidotdev/providers/commit/76affdd8a634f7e3a655c2203cbf8224efe54c90) Thanks [@coopbri](https://github.com/coopbri)! - `runMigrations` no longer re-runs migrations recorded by a legacy tracker. Some services' `drizzle.__drizzle_migrations` tables hold the migration tag (`0000_boring_rocket_racer`) in the `hash` column instead of the file's sha256. drizzle's own migrator never reads that column, so those services booted fine, but `runMigrations` matched on sha256 only, treated every such migration as untracked and shadowed, and re-ran it on boot (re-running `ENABLE ROW LEVEL SECURITY` over live tables hit the lock timeout and crash-looped the service). A tracker row holding either the sha256 or the tag now counts as tracked, in the shadowed-migration and reconcile paths alike. `isMigrationTracked` is exported for services that check their own tracker.

## 0.4.0

### Minor Changes

- [#93](https://github.com/omnidotdev/providers/pull/93) [`5bfbbe1`](https://github.com/omnidotdev/providers/commit/5bfbbe1f42264854090bd30426b3c31daf44e592) Thanks [@coopbri](https://github.com/coopbri)! - The Synapse client reports every charge a call settled as `chargeIds` (the gateway lists them comma-separated in `x-synapse-charge-id`, since a cascade bills each attempt). `chargeId` stays as the first one and is deprecated.

## 0.3.0

### Minor Changes

- [#90](https://github.com/omnidotdev/providers/pull/90) [`b7ce4f1`](https://github.com/omnidotdev/providers/commit/b7ce4f1bd295e643ced559beda1945a9c798f7b0) Thanks [@coopbri](https://github.com/coopbri)! - The Synapse client passes `outputConfig` through as Anthropic `output_config` (structured output with a JSON schema, and effort), and each result now reports the model that actually served the call (`model`), why generation stopped (`stopReason`), and the gateway's charge for the call (`chargeId`, from the new `x-synapse-charge-id` header). The billing provider gains an optional `reverseCharge`, which asks Aether to refund one such charge in full, at most once, so a product never charges for a call it could not use.

## 0.2.0

### Minor Changes

- [#79](https://github.com/omnidotdev/providers/pull/79) [`ac1d1a2`](https://github.com/omnidotdev/providers/commit/ac1d1a24ef3109ac6811b8ab424f54cb4a476ad3) Thanks [@coopbri](https://github.com/coopbri)! - Show a workspace's account credit and link its invoices on a product's billing page. `billing.getAccountCredit(entityType, entityId, accessToken)` reads the credit Stripe applies to the workspace's next invoice (null when the user may not see it), `accountCreditDisplay` and `formatMinorAmount` format it, and `AccountCreditNotice` from `@omnidotdev/providers/react` renders "Account credit: $10.00, applied to your next invoice" with an Invoices link built by the new `hubInvoicesUrl`. Account credit is separate from prepaid Omni credits and is always labeled as such.

- [#41](https://github.com/omnidotdev/providers/pull/41) [`2258070`](https://github.com/omnidotdev/providers/commit/2258070083046feb76a63e313351909f6585a590) Thanks [@coopbri](https://github.com/coopbri)! - Add an `@omnidotdev/providers/ai-client` module: the browser-side AI layer shared across products. It ships `createManagedAiAuth` (OAuth Authorization Code + PKCE sign-in for the managed generation path against Gatekeeper, with an injectable native/desktop flow and `prompt=login` by default), `createGatewayClient` (one-shot structured POST to a product AI gateway, bearer on the managed path, BYOK anonymous, generic user-safe errors), `classifyGatewayError` (map a gateway HTTP status onto a UI action), and a `useManagedAiAuth` React hook. Complements the server-side `./ai` Synapse client; streaming chat and the agentic tool loop run through TanStack AI, not this module.

- [#44](https://github.com/omnidotdev/providers/pull/44) [`5d71bbb`](https://github.com/omnidotdev/providers/commit/5d71bbb0cacd2d0808f4b781ceab1f5fdd710674) Thanks [@coopbri](https://github.com/coopbri)! - Add `createSynapseProvisioner` to the `@omnidotdev/providers/ai` module: the shared per-user Synapse managed-key provisioner. It lazily provisions and caches (per user, with a configurable TTL) a per-user Synapse key via Synapse's internal `provision-managed-key` endpoint, authorized by the fleet gateway secret, and labels keys with a configurable `source`. It replaces the identical hand-rolled copies in facet-api and creator-api so the fleet shares one implementation; `resolveKey` throws on a provisioning failure so a caller can fall back to its shared managed key.

- [#37](https://github.com/omnidotdev/providers/pull/37) [`f381fbc`](https://github.com/omnidotdev/providers/commit/f381fbcaf3eb876e7dd186e499b083049684c53b) Thanks [@coopbri](https://github.com/coopbri)! - Add an `@omnidotdev/providers/ai` module with `createSynapseClient`, the one blessed wrapper over the Synapse AI router's Anthropic-compatible `/v1/messages` endpoint (BYOK key override, cost estimation from a per-model rate when Synapse reports none, timeout, non-leaking errors). This is the text/LLM backend of the generation capability, so products (facet, keystone, creator) can converge on it instead of each hand-rolling a client.

- [#72](https://github.com/omnidotdev/providers/pull/72) [`2a3af65`](https://github.com/omnidotdev/providers/commit/2a3af65014e6a4d1d00f3bca3042c7b563e074ee) Thanks [@coopbri](https://github.com/coopbri)! - The Prism analytics client now carries first-touch campaign attribution: the whitelisted `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `ref` parameters from the URL a tab landed on are kept for that tab and attached to every event, so conversions (e.g. a signup several pages later) can be broken down by source and campaign. The rest of the query string is never sent.

- [#75](https://github.com/omnidotdev/providers/pull/75) [`f36cc7d`](https://github.com/omnidotdev/providers/commit/f36cc7dbeb8377d191742637672bb7e4a71c6678) Thanks [@coopbri](https://github.com/coopbri)! - The Prism analytics client accepts an optional `sanitizePath(pathname)` hook that rewrites the path before it is sent (e.g. `/c/abc123` to `/c/:id`) so ids and capability tokens in URLs never reach analytics storage; returning null drops the event.

- [`6bbede2`](https://github.com/omnidotdev/providers/commit/6bbede2d7836c0b5e2af9b0d476b28d84556993f) Thanks [@coopbri](https://github.com/coopbri)! - feat(billing-emails): shared product-named billing email templates

  Add a `@omnidotdev/providers/billing-emails` module: `productNameFromAppId`
  (canonical catalog name normalization) plus branded, product-named templates
  (payment failed, receipt, renewal reminder, canceled, trial, spend/credit
  alerts). Single source of truth so every product renders the same billing
  emails instead of each reimplementing them, letting products with their own
  Stripe integration (Halo, Crystal) match Aether's branded emails.

- [#62](https://github.com/omnidotdev/providers/pull/62) [`b2406ef`](https://github.com/omnidotdev/providers/commit/b2406ef9155d6e3305a76343eafa68cb3f34fce3) Thanks [@coopbri](https://github.com/coopbri)! - billing: add two shared AI cost-control primitives so every AI product contains free-tier abuse and degrades on billing outages the same way, instead of re-implementing them per service.
  - `createSpendBreaker` / `utcDayKey` / `SpendBreaker`: a daily, real-cents money-safety ceiling (independent of marked-up credits). Trips once the UTC-day ceiling is reached, resets at the day boundary, and disables cleanly at a non-positive ceiling. Products keep a durable DB-backed implementation of the `SpendBreaker` contract; this in-memory one is the test fake and DB-less fallback.
  - `createEntitlementCapResolver` / `createStaticCapResolver` / `CapResolver`: resolve an entity's monthly credit cap from its `included_credits` entitlement (generalized over product, entity type, and feature key), degrading to a static fallback on any outage, missing entitlement, or unparseable value, so a service never crashes and never hands out an unbounded cap.

- [#66](https://github.com/omnidotdev/providers/pull/66) [`6d4a24c`](https://github.com/omnidotdev/providers/commit/6d4a24ce52d2ec79b60d08884ec584fec5d87214) Thanks [@coopbri](https://github.com/coopbri)! - Carry the bundle AI allowance in whole credits: `PublicBundle.monthlyAiCredits` (1 credit = $0.01 of retail AI spend) replaces `monthlyCreditAllowance` (retail USD), and the public catalog query reads omni-api's `monthlyAiCredits` instead of the deprecated USD field

- [`b3062b0`](https://github.com/omnidotdev/providers/commit/b3062b085e9fbc3c194a627fa1cf6c216210d67e) Thanks [@coopbri](https://github.com/coopbri)! - Add a `trustedProxyHops` option to `clientIp` / `clientIpKey` / `identityKey`. When set, the client IP is read from the right of `x-forwarded-for`, skipping the entries written by that many trusted appending proxies, so a client-supplied left-most entry can no longer mint a fresh rate-limit bucket per request. `x-real-ip` is ignored in this mode. Omitting the option keeps the legacy left-most behavior, which is spoofable behind any appending proxy; set it on every service whose proxy topology is known (e.g. `1` behind the Fractal gateway).

- [#38](https://github.com/omnidotdev/providers/pull/38) [`61a06de`](https://github.com/omnidotdev/providers/commit/61a06de11c12239c9866e5e6543c082142991b7a) Thanks [@coopbri](https://github.com/coopbri)! - billing: add `creditsFromCostCents` and `DEFAULT_CREDIT_COGS_MARKUP`, the one fleet definition of the model-cost-to-credit conversion. A credit is a retail unit (default 2.0 markup, ~50% gross margin), so AI usage is not metered at cost. Product services should adopt this instead of hand-rolling `ceil(costCents * markup)`.

- [#64](https://github.com/omnidotdev/providers/pull/64) [`b6268cc`](https://github.com/omnidotdev/providers/commit/b6268cc743c639e76fe12ddb1b48cde466b093b4) Thanks [@coopbri](https://github.com/coopbri)! - billing: add the shared credit display helpers so every product shows credits from the Aether balance instead of a local ledger. Aether stores the shared credit balance in retail USD (`numeric(12,4)`); a credit is a $0.01 display unit.
  - `CENTS_PER_CREDIT`: the one definition of the credit unit (1 retail cent), now also used by `creditsFromCostCents`. `CREDITS_PER_USD` derives from it.
  - `creditsFromBalanceUsd`: balance (decimal string or number) to whole credits, rounded down so a balance never overstates what the user can spend (overdrawn balances round toward more debt). Exact decimal math, no float drift (`"0.0150"` is 1, `0.29` is 29).
  - `creditsFromChargeUsd`: an already-retail charge to whole credits, rounded up so a cost is never understated (same direction as `creditsFromCostCents`).
  - `usdFromCredits`: whole credits to retail USD, the exact inverse.
  - `formatCredits`: locale-grouped whole-number formatter (floors fractional input).

  Malformed or non-finite input throws `TypeError`; results beyond the safe-integer range throw `RangeError`.

- [#83](https://github.com/omnidotdev/providers/pull/83) [`372b925`](https://github.com/omnidotdev/providers/commit/372b925d2d1364c3538807f19e683b22ea72eaf7) Thanks [@coopbri](https://github.com/coopbri)! - Removed `gatekeeperDashboardUrl`. The identity dashboard is retired, so link to the account hub with `accountUrl` or `workspacesUrl` instead.

- [#31](https://github.com/omnidotdev/providers/pull/31) [`3e40f11`](https://github.com/omnidotdev/providers/commit/3e40f1173ecd767836f6e328d524d6a9cb34639a) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/ecosystem`: a transport-agnostic broker plus injected
  Halo (buy), Crystal (support), Herald (email capture), and Arbor (repo showcase)
  connections, with TTL cache and request coalescing. Extracted from the Keystone
  and Blink brokers so surface-rendering products share one fail-soft, link-out
  degrading contract. App-integration glue (HTTP routes, browser runtime) stays in
  each consumer.

- [#32](https://github.com/omnidotdev/providers/pull/32) [`b89fdaf`](https://github.com/omnidotdev/providers/commit/b89fdafb6ddf7024ec225b6a3c88e467d00f35c7) Thanks [@coopbri](https://github.com/coopbri)! - Add `createTtlReadCache` to `@omnidotdev/providers/ecosystem`: a short-TTL
  read-through cache with a shorter negative-result TTL and a bounded entry count,
  for caching public ecosystem reads (products, creators) so a traffic burst
  collapses onto a single upstream call. Complements the existing `createTtlCache`
  and `createCoalescer`.

- [#74](https://github.com/omnidotdev/providers/pull/74) [`4f5bee0`](https://github.com/omnidotdev/providers/commit/4f5bee0d0fc44368a27e558d750f3ffeb68aba67) Thanks [@coopbri](https://github.com/coopbri)! - Add email attachments to the notifications provider. `EmailParams` takes an optional `attachments` array of `EmailAttachment` (`filename`, `content` as raw bytes or a base64 string, optional `contentType`, and optional `contentId` for inline `cid:` images), and the Herald provider base64-encodes byte content and forwards the files on every recipient's message. `EmailAttachment` is exported from the root and `./notifications` entry points. Herald enforces the limits (at most 20 files and 25 MiB total per message, executable and script types refused); a refused attachment returns `{ success: false }` with Herald's reason and is not retried.

- [#73](https://github.com/omnidotdev/providers/pull/73) [`47f20b4`](https://github.com/omnidotdev/providers/commit/47f20b4497f3a4bb66739af6955a598867ba98ac) Thanks [@coopbri](https://github.com/coopbri)! - Add `GatekeeperOrgClient.resolveUserEmail(sub, serviceToken)`, which resolves an IdP subject to the user's email via Gatekeeper's service-only `/api/user/resolve-email` route (gated on the org-sync service token). This bridges the central consent ledger (keyed by subject) to email systems like Herald (keyed by address), so a consumer acting on a consent change can find the address to suppress or resubscribe.

- [#80](https://github.com/omnidotdev/providers/pull/80) [`12bdd32`](https://github.com/omnidotdev/providers/commit/12bdd329f861cd046e66656514c7e22c7b408036) Thanks [@coopbri](https://github.com/coopbri)! - feat(graphql-surface): add a reviewed GraphQL surface guard

  Add a `@omnidotdev/providers/graphql-surface` module for API test suites.
  `assertSchemaSurface` loads a service's built schema and fails unless every
  `Query`, `Mutation` and `Subscription` field is listed in a per-API policy with
  the rule that authorizes it, so a newly generated table, column or custom
  mutation cannot ship until someone reviews it. Entries for fields that no longer
  exist fail too, keeping the policy an accurate record. `findGeneratedCrudMutations`
  and `findTableReadFields` detect auto-generated CRUD and table reads by shape for
  fail-closed assertions, and `listRootFields` bootstraps a policy. `graphql` is an
  optional peer dependency and stays external, so schemas built by the service
  pass the module's type checks.

- [#77](https://github.com/omnidotdev/providers/pull/77) [`befca41`](https://github.com/omnidotdev/providers/commit/befca41da6147a9f7762b22b26b76d1ad65811ae) Thanks [@coopbri](https://github.com/coopbri)! - feat(react): one-click account hub billing links and `hubCreditsUrl`

  `hubPlanUrl` and `hubManageUrl` links now land on Stripe Checkout and the
  billing portal in one click: the account hub creates the session
  server-side and redirects straight to it, signing the user in first when
  needed, and only stops on its own page when it needs the user (choosing a
  workspace, a workspace they cannot buy for, an unknown plan, or a plan the
  workspace already has). The link format is unchanged.

  Add `hubCreditsUrl(accountBaseUrl, { product?, workspace?, pack? })` for
  "Buy credits" actions: with a `pack` it goes straight to Stripe Checkout for
  that credit pack, otherwise it opens the hub's pack picker.

- [#71](https://github.com/omnidotdev/providers/pull/71) [`9cbd639`](https://github.com/omnidotdev/providers/commit/9cbd6396c1ff78e6db6f3d2d51efbb8c20e1ae1d) Thanks [@coopbri](https://github.com/coopbri)! - feat(react): link plan purchases and plan management to the account hub

  Add `hubPlanUrl(accountBaseUrl, { product, plan, interval, workspace?, returnUrl? })`
  and `hubManageUrl(accountBaseUrl, { product, workspace, returnUrl? })`, the
  canonical account hub links for buying a product plan and managing a
  workspace's plan. Products show their own pricing, but "Upgrade" and "Manage
  billing" link here instead of running checkout or the billing portal
  themselves.

- [#46](https://github.com/omnidotdev/providers/pull/46) [`5dc3159`](https://github.com/omnidotdev/providers/commit/5dc315939682ad5a01666c0e6df9336fa202982a) Thanks [@coopbri](https://github.com/coopbri)! - `runMigrations` now sets a Postgres `lock_timeout` (default 10s) on the migration connection, so a migration that must wait for a lock fails fast instead of queuing a lock request that head-of-line-blocks reads on the table. This guards against the failure mode where an `ALTER TABLE` queues its `ACCESS EXCLUSIVE` lock behind a long-running transaction (e.g. an abandoned `pg_dump` holding `ACCESS SHARE`) and silently blocks every read of that hot table until the holder clears. Configurable via the new `lockTimeoutMs` option (`0` disables it); the pure `buildMigrationPoolConfig` helper and `DEFAULT_LOCK_TIMEOUT_MS` are exported from `@omnidotdev/providers/db`.

- [#29](https://github.com/omnidotdev/providers/pull/29) [`931c90a`](https://github.com/omnidotdev/providers/commit/931c90a8cbe82d03234ca1a5c9e7aa130c75dfc3) Thanks [@coopbri](https://github.com/coopbri)! - feat(events): add `submitApplication` helper for cross-product application submissions

  Products submit applications into the Bifrost review queue by emitting a
  `<product>.application.submitted` CloudEvent. Each product previously hand-wrote
  the event type and `data` envelope, and duplicated the non-empty-handle rule
  Bifrost enforces at ingest. `submitApplication(emit, submission)` now owns that
  contract: it derives the event type from `product`, guarantees a non-empty
  `handle` (falling back to the email local-part then the user id), and normalizes
  the payload, so adding a product's application is one typed call.

  Also exports `ApplicationSubmittedData` (the canonical emitted `data` shape, for
  receivers to import) and `applicationSubmittedSchema` /
  `applicationSubmittedSchemaRegistration(product, source)` so every product
  registers the same validated `payloadSchema` (required identity fields, non-empty
  `handle`) instead of a bare name with no wire validation.

- [#84](https://github.com/omnidotdev/providers/pull/84) [`5c775ae`](https://github.com/omnidotdev/providers/commit/5c775aee2ebdef11a2ab5e91f5a610d8e43cb7f8) Thanks [@coopbri](https://github.com/coopbri)! - `createObserverPlugin` accepts `identityProviderIdType` (`"UUID!"` or `"String!"`) for the type of `Observer.identityProviderId`. It defaults to `"UUID!"`, so existing APIs keep their schema; pass `"String!"` when the identity provider's subjects are not UUIDs, as a generic OpenID Connect provider's may be. Switching changes the API's schema, so clients that declare a `UUID` variable for it must update.

- [#36](https://github.com/omnidotdev/providers/pull/36) [`896f4f1`](https://github.com/omnidotdev/providers/commit/896f4f170b948e89901c823ea037a41d77eb89ff) Thanks [@coopbri](https://github.com/coopbri)! - Add `@omnidotdev/providers/analytics`: a small, dependency-free Prism
  event-tracking client plus a React pageview hook. `createPrismClient({
collectorUrl, product })` enqueues events in memory and flushes them in batches
  to the Prism collector (`POST {collectorUrl}/collect`), using
  `navigator.sendBeacon` on page teardown and a keepalive fetch otherwise. It is a
  graceful no-op when `collectorUrl` is unset and SSR-safe (no-op outside a
  browser), and never sends an ip, cookie, or visitor identifier (the collector
  derives those server-side). `usePageview(client, pathname)` tracks a pageview on
  mount and on pathname change without coupling to any router.

- [#42](https://github.com/omnidotdev/providers/pull/42) [`f0061d8`](https://github.com/omnidotdev/providers/commit/f0061d829f60294185071e7a104d9cd300dac97b) Thanks [@coopbri](https://github.com/coopbri)! - feat(db): shared resilient migration runner

  Add a `@omnidotdev/providers/db` module exporting `runMigrations`: a drop-in
  replacement for the per-service drizzle migrate-on-boot script that self-heals
  migration-tracker drift. On an "already exists" error (a migration re-applied
  because `drizzle.__drizzle_migrations` fell behind the database, e.g. after a
  regen/squash, partial run, or restore) it reconciles the tracker to reality -
  probing each untracked migration in a rolled-back, side-effect-free transaction
  and recording the ones already applied - then retries once. A genuinely pending
  migration still applies; a real error still surfaces.

  This replaces a migrate script that every Elysia API service copied, where a
  plain `migrate()` hard-failed on re-apply and bricked boot (it took a service's
  deploys down for days). `drizzle-orm` and `pg` are optional peer dependencies,
  so non-database consumers are unaffected. An optional `afterMigrate` hook covers
  post-migration DDL drizzle-kit cannot emit (e.g. `FORCE ROW LEVEL SECURITY`).

- [#45](https://github.com/omnidotdev/providers/pull/45) [`4eee303`](https://github.com/omnidotdev/providers/commit/4eee303642a3f8b3a8307bab8c892d5aa0f783ac) Thanks [@coopbri](https://github.com/coopbri)! - Add shared trust/abuse primitives so products stop copy-pasting divergent, fail-open copies. `createModerator` is a Say Less client with a configurable failure stance (fail open by default, `failClosed: true` for public-serve paths) and a request timeout, replacing the ~10 identical `lib/moderation` copies that silently allow all content on any provider error. `identityKey` / `clientIpKey` / `clientIp` extract a stable rate-limit bucket key (Bearer JWT `sub`, else client IP) from any headers-like request, with a `trustProxy` option for services exposed directly to the internet where `x-forwarded-for` is spoofable. These lift Halo's identity-keyed limiter pattern into one place for fleet-wide reuse.

- [#59](https://github.com/omnidotdev/providers/pull/59) [`4431477`](https://github.com/omnidotdev/providers/commit/4431477d9a6d30396773114f98638d9918f84bf8) Thanks [@coopbri](https://github.com/coopbri)! - Support multimodal messages in the shared Synapse `/v1/messages` client (`@omnidotdev/providers/ai`). `SynapseMessage.content` now accepts an array of content blocks (`SynapseContentBlock`: a `text` block or an `image` block with an inline base64 source) in addition to a plain string, matching the Anthropic `/v1/messages` shape and passed through to the gateway unchanged. Enables vision calls (e.g. handing a rendered image to a model for critique) while staying fully backward compatible with text-only turns.

- [#67](https://github.com/omnidotdev/providers/pull/67) [`9084454`](https://github.com/omnidotdev/providers/commit/9084454c845dc0f3b630baf51c28e44fee9cfb23) Thanks [@coopbri](https://github.com/coopbri)! - Read the per-call cost the Synapse gateway reports. `createSynapseClient` now takes `usage.costCents` (real, pre-markup spend) from the gateway's `x-synapse-provider-cost-usd` response header, falling back to the list-rate estimate only when the header is absent, so spend breakers record what a call actually cost (including any model it failed over or escalated to). `usage.chargedUsd` and `usage.credits` expose the retail amount charged (`x-synapse-cost-usd`, `x-synapse-credits`). The header names are exported as `SYNAPSE_COST_HEADERS`. The never-emitted `usage.cost_cents` body field is no longer read

- [#65](https://github.com/omnidotdev/providers/pull/65) [`25a67e5`](https://github.com/omnidotdev/providers/commit/25a67e59c191999133808fc0c2f0bfbb3b7c4519) Thanks [@coopbri](https://github.com/coopbri)! - Support product-scoped Synapse managed keys in `@omnidotdev/providers/ai`. `createSynapseProvisioner` accepts an optional `appId` (the product's Aether app slug) and `resolveKey` an optional third `billingEntity` argument (`{ entityType: "user" | "organization", entityId }`), both sent to Synapse's `provision-managed-key` endpoint so the gateway meters, checks entitlements, and charges usage against the product's app and entity instead of the user's own Synapse account. The scope is validated locally with the same rules Synapse enforces (a `SynapseScopeError` is thrown before any request), keys are cached per identity, app, and billing entity, and provisioning failures throw a `SynapseProvisionError` carrying the HTTP status. `createSynapseClient` now throws a `SynapseRequestError` carrying the gateway's HTTP `status` (e.g. 402 insufficient credits, 503 unavailable) with unchanged messages. Existing call signatures are unchanged.

- [#40](https://github.com/omnidotdev/providers/pull/40) [`2a38a3c`](https://github.com/omnidotdev/providers/commit/2a38a3c62fc9791d68ebaabeb14e467a8784d733) Thanks [@coopbri](https://github.com/coopbri)! - feat(react,auth): funnel workspace creation to the account hub + live org refresh

  Add `workspacesUrl(accountBaseUrl)`, the canonical `${accountBaseUrl}/workspaces`
  destination for the account hub's workspaces console (list, create, manage).
  Products funnel users here instead of shipping their own creation dialogs, so
  the flow, limits, and copy live in one place.

  Add a per-request `forceRefreshOrgs` option to the `getAuth` call
  (`getAuth(request, { forceRefreshOrgs: true })`). It bypasses the in-memory
  organization display cache and re-hydrates the org list live from userinfo for
  that request, writing the fresh result back so subsequent normal requests
  benefit too. List surfaces (e.g. a Workspaces page) use it so a workspace just
  created in the account portal reflects immediately instead of waiting out the
  cache TTL.

### Patch Changes

- [#76](https://github.com/omnidotdev/providers/pull/76) [`5b7c10d`](https://github.com/omnidotdev/providers/commit/5b7c10dc8ba0e8253258740057e0e03c0058d944) Thanks [@coopbri](https://github.com/coopbri)! - Ship the built `sanitizePath` hook in the committed bundle, so git consumers of the Prism analytics client actually get it.

- [#51](https://github.com/omnidotdev/providers/pull/51) [`6a5cd7d`](https://github.com/omnidotdev/providers/commit/6a5cd7dbba20fce0833374d9e6810b1489212ce0) Thanks [@coopbri](https://github.com/coopbri)! - Bump better-auth to 1.7.18 (patch release on the 1.7 security line).

- [#47](https://github.com/omnidotdev/providers/pull/47) [`8681300`](https://github.com/omnidotdev/providers/commit/8681300038d011c7f49e31b395e5b1967e6e778e) Thanks [@coopbri](https://github.com/coopbri)! - Bump better-auth to 1.7.16 to patch security advisories (GHSA-965c-763c-88jm OAuth state usable as a magic link, GHSA-r4xp-prcw-77qf OAuth proxy impersonation, GHSA-44jh-23m7-hpcf drizzle-adapter rate-limit bypass).

- [#69](https://github.com/omnidotdev/providers/pull/69) [`01565f3`](https://github.com/omnidotdev/providers/commit/01565f30d159a352223619a2f6f2592becc1094a) Thanks [@coopbri](https://github.com/coopbri)! - The Aether billing provider now sends the product's service key with the signed-in user's token on checkout, subscription lookup, billing portal, cancel, and renew, so these work for products whose sign-in tokens are not issued for Aether. Set `serviceApiKey` on the provider to use them. Entitlement reads no longer send the user's token, which Aether never used there

- [#28](https://github.com/omnidotdev/providers/pull/28) [`2b3b56b`](https://github.com/omnidotdev/providers/commit/2b3b56ba28e554ffa3fa79b669478415fc8f29e3) Thanks [@coopbri](https://github.com/coopbri)! - feat(catalog): expose `repoUrl` on public catalog products

  The public catalog query and `PublicProduct` now carry `repoUrl`, the canonical
  public source repository for open-source products, sourced from omni-api.

- [#70](https://github.com/omnidotdev/providers/pull/70) [`5a2722f`](https://github.com/omnidotdev/providers/commit/5a2722ff6f2d0ded7b061be5466c4f7538818a53) Thanks [@coopbri](https://github.com/coopbri)! - `createCheckoutSession` now takes the signed-in user's `accessToken` and sends it to Aether with the product's service key and `appId`. Aether requires the user on user checkout and only checks out for that user, so `metadata.externalId` must be their id. Pass the session's access token and set `serviceApiKey` on the provider

- [#43](https://github.com/omnidotdev/providers/pull/43) [`5059c9d`](https://github.com/omnidotdev/providers/commit/5059c9de6ade5aa2bf2ea465154cf1a8a60d4161) Thanks [@coopbri](https://github.com/coopbri)! - fix(db): define `__require` in the db bundle so it imports at runtime

  The `@omnidotdev/providers/db` bundle imports `node:crypto`/`node:fs`/`node:path`
  via plain ESM named imports. The build's `patchNodeInterop` step rewrote those to
  `__require(...)` calls but only defined `__require` when Bun had injected its own
  declaration, which this bundle did not have, so importing the module threw
  `__require is not defined`. Define `__require` (same runtime-safe fallback the
  patch already uses) whenever the rewritten calls are present without a
  declaration.

- [#82](https://github.com/omnidotdev/providers/pull/82) [`f0ccaee`](https://github.com/omnidotdev/providers/commit/f0ccaee37ad8703efea486034b4bef2994ca3f32) Thanks [@coopbri](https://github.com/coopbri)! - fix(db): apply migrations skipped behind a later-stamped tracker row

  `runMigrations` now applies pending journal migrations that drizzle's migrator
  would skip forever. drizzle only runs entries newer than the tracker's newest
  `created_at`, so a tracker row stamped later than pending migrations (for
  example a ledger rebaseline that recorded `now()`) left them unapplied on every
  boot with no error. Such "shadowed" migrations (the untracked journal tail after
  the last tracked entry) are now applied before `migrate` runs, each in its own
  transaction with its tracker row stamped from the journal, under an advisory
  lock so replicas booting together do not double-apply. A shadowed migration
  whose objects already exist is recorded as applied, matching the existing
  reconcile path. Untracked entries that precede a tracked one (migrations edited
  after they were applied) are left alone. `findShadowedMigrations` is exported
  for callers that want to detect the drift without applying anything.

- [#68](https://github.com/omnidotdev/providers/pull/68) [`bcb81c2`](https://github.com/omnidotdev/providers/commit/bcb81c20eb0ecf3a849e5f6a2a8fedaf89ef84a2) Thanks [@coopbri](https://github.com/coopbri)! - Fix the Halo and Herald ecosystem connections to match those services' real GraphQL schemas. Halo's `quickBuyCheckout` takes flat arguments (there is no `QuickBuyCheckoutInput`), so every brokered buy failed validation and fell back to a link-out. Herald's `addContact` returns `ContactPayload { contactId }`, not a nested `contact`, so every subscribe reported failure even when the contact was added.

- [#19](https://github.com/omnidotdev/providers/pull/19) [`01372a3`](https://github.com/omnidotdev/providers/commit/01372a322627871eab4147d36080c695ee4e38b9) Thanks [@coopbri](https://github.com/coopbri)! - fix(events): paginate `listSubscriptions` so it returns every subscription

  The HTTP events provider's `listSubscriptions` fetched only the first page of the
  `/api/v1/subscriptions` endpoint (default page size 20), so in an org with more
  than 20 subscriptions it silently omitted the rest. Existence checks against the
  result (e.g. boot-time self-registration) then failed to find an existing
  subscription and tried to recreate it. It now pages through all results.

- [#86](https://github.com/omnidotdev/providers/pull/86) [`58c4ecc`](https://github.com/omnidotdev/providers/commit/58c4ecc0bf8ba985a491cb1f057b1cf5fc7c9dcb) Thanks [@coopbri](https://github.com/coopbri)! - fix(auth): forward the rotated session cookie with `appendResponseHeader`

  `getAuth` forwarded Better Auth's rotated account cookie with `getResponseHeaders().append`, but current TanStack Start returns a read-only snapshot from `getResponseHeaders()`, so the cookie never reached the response and the browser kept replaying the old refresh token. It now uses `appendResponseHeader`, falling back to the live headers only on older hosts without it. Apps that wired `forwardSetCookie: (raw) => getResponseHeaders().append(...)` themselves have the same bug: drop the override and let the default forward it.

- [#21](https://github.com/omnidotdev/providers/pull/21) [`5b1f5ef`](https://github.com/omnidotdev/providers/commit/5b1f5ef09676fe1f38b5d6d38de3476a0fb58e75) Thanks [@coopbri](https://github.com/coopbri)! - fix(auth): forward the rotated refresh-token cookie automatically in getAuth

  `getAuth` now forwards Better Auth's rotated (chunked) account cookie by default
  via TanStack Start's `getResponseHeaders().append`, instead of requiring every
  app to wire the `forwardSetCookie` hook. When the hook was omitted the browser
  kept replaying the pre-rotation refresh token; past the issuer's theft-detection
  grace window that tore down the token family, so token-derived data (e.g.
  `organizations`) came back empty until a full re-login. This is the exact
  "logged in long enough and the dashboard goes empty" bug, and it was silently
  present in every app that forgot the hook.

  `forwardSetCookie` is retained as an optional override (non-TanStack hosts,
  custom behavior); when supplied it wins, so apps that already wire it are
  unaffected and there is no double-forward. The TanStack import is a lazy,
  optional runtime peer: a consumer without it that supplies no override keeps the
  prior no-op rather than crashing.

- [#24](https://github.com/omnidotdev/providers/pull/24) [`e02f4dd`](https://github.com/omnidotdev/providers/commit/e02f4ddb194b8a04e08e81cff29ae399127b0d6d) Thanks [@coopbri](https://github.com/coopbri)! - fix(storage): harden the S3 storage provider against stale keep-alive socket hangs

  `S3StorageProvider` built its client with the default `@aws-sdk/client-s3` request handler, which pools keep-alive sockets and sets no aborting request timeout. Against an S3 store reached over a NAT/edge that silently idle-drops connections (Garage at `s3.omni.dev`), the pool fills with zombie sockets and every reuse hangs ~30s until the upstream gives up. This is the failure that took down halo-api media serving on 2026-09-01.

  The client is now built through `createResilientS3Client` (also exported for direct use): `keepAlive: false` so a socket is never reused, plus `throwOnRequestTimeout: true` with a `requestTimeout` (a plain `requestTimeout` on `@smithy/node-http-handler` v4 only warns and keeps hanging on Bun) and a `connectionTimeout`. Consumers pick up the fix on their next dependency bump.

- [#84](https://github.com/omnidotdev/providers/pull/84) [`5c775ae`](https://github.com/omnidotdev/providers/commit/5c775aee2ebdef11a2ab5e91f5a610d8e43cb7f8) Thanks [@coopbri](https://github.com/coopbri)! - `createOidcClient` now finds the discovery document of an issuer that has a path (such as `https://auth.example.com/dex` or `https://sso.example.com/realms/acme`) by appending `/.well-known/openid-configuration` to the issuer, as OpenID Connect Discovery specifies. Root issuers resolve to the same URL as before.

- [`cdbbff9`](https://github.com/omnidotdev/providers/commit/cdbbff96d2b0fa9422028e48598ca9e914e09286) Thanks [@coopbri](https://github.com/coopbri)! - fix(react): point `gatekeeperOrgManageUrl` at the account hub `@handle` org route

  `gatekeeperOrgManageUrl` now returns `${accountBaseUrl}/@<slug>` instead of
  `${accountBaseUrl}/organizations/<slug>`, converging products' org/member deep
  links on the platform `@handle` grammar (the same shape every product uses to
  address a workspace). The account hub serves this canonically and redirects the
  legacy `/organizations/<slug>` and `?org=` forms, so consumers adopt the new URL
  by bumping to this version at their own pace.

- [#87](https://github.com/omnidotdev/providers/pull/87) [`6415270`](https://github.com/omnidotdev/providers/commit/64152706c4d6124bd20176d585b290784d76caaf) Thanks [@coopbri](https://github.com/coopbri)! - Stop logging email addresses. The Herald notification provider's `email sent` log now records the recipient count (`recipientCount`) and Herald's `messageId` instead of the recipient addresses (`to`). The auth helpers (`createGetAuth` and the organization hydrator) now log only an error's message on failure rather than the whole error object, since a failed ID token verification carries the decoded claims, including the user's email, as a property of the error.

- [#30](https://github.com/omnidotdev/providers/pull/30) [`1673bff`](https://github.com/omnidotdev/providers/commit/1673bffa5fe683fd92ef17eb4b817ed49d5c3ea8) Thanks [@coopbri](https://github.com/coopbri)! - fix(events): `submitApplication` rejects instead of throwing on missing identity

  A missing required identity field (`product`/`applicationId`/`userId`) now
  rejects the returned promise rather than throwing synchronously, so a caller's
  fire-and-forget `.catch(...)` catches every failure and a submission emit can
  never break the mutation it runs in.

- [#88](https://github.com/omnidotdev/providers/pull/88) [`3945a43`](https://github.com/omnidotdev/providers/commit/3945a43919aabaee21a2ad4a31401cabc8a12cb7) Thanks [@coopbri](https://github.com/coopbri)! - Releases are now cut automatically and tagged on GitHub (`vX.Y.Z`, with a GitHub release and changelog), so consumers can pin a release with `github:omnidotdev/providers#vX.Y.Z` instead of a bare commit. The package is marked private and is not published to npm.

- [#85](https://github.com/omnidotdev/providers/pull/85) [`548ab46`](https://github.com/omnidotdev/providers/commit/548ab46197f12b21c999c62e02f173203c60b789) Thanks [@coopbri](https://github.com/coopbri)! - Add Warden's `profile` and `store` types to `WARDEN_RELATIONS`

  Warden's authorization model now defines `profile` (Blink, `creator`) and `store` (Halo, `owner`, `admin`, `editor`, `member`), so permission checks against those types type-check.

- [#78](https://github.com/omnidotdev/providers/pull/78) [`bbd1173`](https://github.com/omnidotdev/providers/commit/bbd1173908114300b9d5dd7b760194fa0fe56631) Thanks [@coopbri](https://github.com/coopbri)! - feat(auth): add `createOrganizationHydrator` for workspace claims in slim tokens

  Apps that read the workspace (organization) claim straight from the ID token
  can now call `createOrganizationHydrator({ userinfoUrl }).resolve(claims, accessToken)`
  to get the same rich `OrganizationClaim[]` whether the token carries the full
  claim or ids only. Slim claims are hydrated from Gatekeeper userinfo with a short
  per-user in-memory cache, the userinfo subject must match the token, and any
  failure resolves to an empty list. `createGetAuth` now uses the same hydrator,
  and its cache is bounded.
