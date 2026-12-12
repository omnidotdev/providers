import { readOrgClaims } from "./claims";
import { hostSetCookieForwarder } from "./forwardCookie";
import {
  createOrganizationHydrator,
  isSlimOrganizationClaim,
} from "./organizations";
import { hashIdpSession } from "./sessionStatus";
import { ensureFreshAccessToken, isInvalidGrant } from "./token";

import type { AuthCache } from "./cache";
import type { OidcClient } from "./oidc";
import type { AuthStatus } from "./sessionStatus";
import type { TokenResult } from "./token";
import type { OrganizationClaim } from "./types";

/** Token body returned by Better Auth's `getAccessToken` / `refreshToken` */
type BetterAuthTokenBody = {
  accessToken?: string;
  accessTokenExpiresAt?: Date | string;
  idToken?: string | null;
};

/**
 * A Better Auth token method (`getAccessToken` / `refreshToken`).
 *
 * Better Auth performs the OIDC refresh-token rotation INTERNALLY during this
 * call and emits the rotated (chunked) account cookie as `Set-Cookie` on the
 * response headers, not on the plain return value. The `returnHeaders: true`
 * overload exposes those headers as `{ headers, response }` so `getAuth` can
 * forward the rotated cookie to the browser; without forwarding it, the browser
 * keeps replaying the pre-rotation refresh token, which the issuer revokes past
 * its theft-detection grace window and poisons the session.
 */
type BetterAuthTokenFn = {
  (opts: {
    body: { useAccountCookie: true };
    headers: Headers;
  }): Promise<BetterAuthTokenBody | null>;
  (opts: {
    body: { useAccountCookie: true };
    headers: Headers;
    returnHeaders: true;
  }): Promise<{ headers: Headers; response: BetterAuthTokenBody | null }>;
};

/**
 * Minimal Better Auth API surface required by `createGetAuth`.
 * Apps pass their BA instance and the factory uses only these methods,
 * keeping providers decoupled from Better Auth's full type surface.
 */
type BetterAuthApi = {
  getSession: (opts: { headers: Headers }) => Promise<{
    user: {
      id: string; // biome-ignore lint/suspicious/noExplicitAny: dynamic BA plugin fields
      [key: string]: any;
    }; // biome-ignore lint/suspicious/noExplicitAny: dynamic BA plugin fields
    [key: string]: any;
  } | null>;
  getAccessToken: BetterAuthTokenFn;
  refreshToken: BetterAuthTokenFn;
  signOut: (opts: { headers: Headers }) => Promise<unknown>;
  /**
   * List the OAuth/credential accounts linked to the session user. OPTIONAL so a
   * host that does not expose it still type-checks; when present, `getAuth` uses
   * it to recover `identityProviderId` from the persisted OAuth account in a
   * degraded session (see the recovery note below). Better Auth's
   * `auth.api.listUserAccounts` matches this shape.
   */
  listUserAccounts?: (opts: { headers: Headers }) => Promise<
    // biome-ignore lint/suspicious/noExplicitAny: dynamic BA account fields
    Array<{ providerId: string; accountId: string; [k: string]: any }>
  >;
};

type SetCookieFn = (
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "lax" | "strict" | "none";
    path?: string;
    maxAge?: number;
  },
) => void;

type ResolveRowIdParams = {
  /** OIDC `sub` claim — stable identity-provider user identifier */
  identityProviderId: string;
  /** Fresh access token for calling the consuming app's API */
  accessToken: string;
  /** Better Auth user record (includes `id`, `email`, plugin fields) */
  user: { id: string; email: string; [key: string]: unknown };
};

type ResolveRowIdFn = (params: ResolveRowIdParams) => Promise<string | null>;

type GetAuthConfig = {
  /** Better Auth server instance (`auth.api`) */
  authApi: BetterAuthApi;
  /** OIDC client for ID token verification (from `createOidcClient`) */
  oidc: OidcClient;
  /** Auth cache for encrypted cookie storage (from `createAuthCache`) */
  authCache: AuthCache;
  /** Cookie setter (e.g. `setCookie` from `@tanstack/react-start/server`) */
  setCookie: SetCookieFn;
  /**
   * OPTIONAL override for how a raw `Set-Cookie` header emitted by Better Auth's
   * internal refresh-token rotation is forwarded onto the outgoing response.
   *
   * By default this is unnecessary: `getAuth` forwards the rotated account
   * cookie automatically via TanStack Start's `appendResponseHeader`, so
   * every Omni app persists the new refresh token WITHOUT wiring anything. Supply
   * this only to override that default (a non-TanStack host, or custom behavior).
   *
   * Why forwarding matters: Better Auth rotates the OIDC refresh token during
   * `getAccessToken`/`refreshToken` and emits the new account cookie ONLY on the
   * response headers of that call. Without forwarding it, the browser keeps
   * replaying the pre-rotation refresh token, which the issuer revokes past its
   * theft-detection grace window, tearing down the token family and leaving
   * `organizations` empty ("No workspaces yet"). This was the exact hole that
   * silently emptied dashboards across the fleet when each app had to remember to
   * wire the hook and did not, so the forwarding now lives here by default.
   *
   * Called once per raw `Set-Cookie` header on the SUCCESS path only. The
   * account cookie is CHUNKED, so expect several headers per rotation
   * (`<prefix>.account_data`, `<prefix>.account_data.1`, ...), including
   * deletion headers for chunks no longer needed. Each is passed verbatim (name,
   * value, attributes) or the cookie is corrupted.
   */
  forwardSetCookie?: (setCookieHeader: string) => void;
  /**
   * Provider id of the OAuth account to recover `identityProviderId` from when a
   * degraded session has no fresh token to decode it out of (default `"omni"`,
   * the Omni genericOAuth provider). The token flow still selects the account by
   * its signed cookie (`useAccountCookie`), not this; it is used ONLY by the
   * `listUserAccounts` fallback. Override only for a non-`omni` provider id.
   */
  providerId?: string;
  /** Log prefix for console output (default: "[getAuth]") */
  logPrefix?: string;
  /**
   * Resolve the consuming app's user-row UUID for the authenticated caller.
   * Called once on cache miss after the access token and `identityProviderId`
   * are available. The resolved value is stored in the encrypted cache cookie
   * and exposed as `session.user.rowId` on subsequent requests.
   *
   * Without this resolver, `session.user.rowId` is left undefined — the
   * Better Auth `user.id` is NOT a substitute, since it is not the consuming
   * app's row UUID.
   *
   * Resolver errors are logged and swallowed so transient failures don't
   * collapse the session; `rowId` simply remains unset until a later request
   * succeeds.
   */
  resolveRowId?: ResolveRowIdFn;
  /**
   * TTL (ms) for the in-memory per-user cache of userinfo-hydrated
   * organizations. Once tokens carry org ids only, organizations are hydrated
   * from the userinfo endpoint; without this cache that would be a userinfo
   * round-trip on every request. Short TTL keeps it fresh enough for display
   * data while sparing the IDP. Default 60s; set 0 to disable.
   */
  orgCacheTtlMs?: number;
  /** Clock for the org cache, injectable for tests. Default `Date.now`. */
  now?: () => number;
};

/** Per-request options for a `getAuth` call. */
type GetAuthOptions = {
  /**
   * Bypass the in-memory organization display cache and re-hydrate the org list
   * live from userinfo for this request. Defaults to `false`. Use on surfaces
   * that must show a workspace created out-of-band (e.g. in the account portal)
   * without waiting out the cache TTL. The fresh result is written back, so the
   * next normal request benefits too.
   */
  forceRefreshOrgs?: boolean;
};

type GetAuthSession = {
  accessToken?: string;
  /**
   * How the sign-in stands with the identity provider (see `AuthStatus`).
   * `ended` and `degraded` sessions carry no access token and no
   * organizations: render a sign-in prompt (or restore the sign-in with
   * `useIdentitySync`), never "signed in with no workspaces"
   */
  authStatus: AuthStatus;
  /**
   * Fingerprint of the identity provider session the app's tokens were issued
   * under (`hashIdpSession` of the ID token's `sid`), when the ID token
   * carries one. Pass it to `useIdentitySync` so the browser notices the
   * identity provider session was replaced, even by the same account
   */
  idpSessionHash?: string;
  organizations: OrganizationClaim[];
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
    identityProviderId?: string | null;
    /**
     * Consuming app's user-row UUID. Populated via the `resolveRowId`
     * callback supplied to `createGetAuth`; undefined if no resolver was
     * configured or the resolver has not yet succeeded.
     */
    rowId?: string;
    // biome-ignore lint/suspicious/noExplicitAny: dynamic BA plugin fields
    [key: string]: any;
  };
  /**
   * The session row without its token, IP, or user agent: apps hand this
   * result to the browser, and the token is the httpOnly cookie's value
   */
  session: {
    id: string;
    expiresAt: Date | string;
    // biome-ignore lint/suspicious/noExplicitAny: dynamic BA plugin fields
    [key: string]: any;
  };
  // biome-ignore lint/suspicious/noExplicitAny: dynamic BA plugin fields
  [key: string]: any;
};

/**
 * Create a `getAuth` function for an Omni app.
 *
 * Encapsulates the standard auth flow: session lookup, token refresh
 * via `ensureFreshAccessToken`, OIDC-verified ID token decoding,
 * organization claim extraction, and encrypted cookie caching.
 *
 * The token refresh is single-flighted per session so a page-load request
 * burst never races refresh-token rotation against itself. A refresh failure
 * (including `isInvalidGrant`) never tears down the still-valid session: it
 * degrades to a session without a fresh access token (`authStatus:
 * "degraded"`) rather than force-logging-out a user who merely lost a benign
 * rotation race. An access token the identity provider refuses (userinfo 401,
 * the sign-in ended) is dropped and reported as `authStatus: "ended"`, never
 * served as a signed-in session with no workspaces. Neither signs anyone out
 * here: the browser restores the sign-in (see `useIdentitySync`).
 * @param config - Auth configuration
 * @returns `getAuth(request)` function that resolves to session or null
 */
function createGetAuth(config: GetAuthConfig) {
  const {
    authApi,
    oidc,
    authCache,
    setCookie,
    logPrefix = "[getAuth]",
    resolveRowId,
    forwardSetCookie,
    orgCacheTtlMs = 60_000,
    now = Date.now,
    providerId = "omni",
  } = config;

  // Resolve the cookie forwarder ONCE. Prefer an explicit override; otherwise
  // fall back to TanStack Start's `appendResponseHeader` so forwarding is
  // automatic and no app has to remember to wire it (the omission that silently
  // emptied dashboards fleet-wide). The tanstack import is lazy and optional: a
  // non-tanstack consumer that supplies no override keeps the prior no-op (the
  // rotated cookie is dropped) rather than crashing. The helper is resolved
  // once, but invoked per request inside the closure so it always writes the
  // current request's response (see `hostSetCookieForwarder`).
  let forwarder: ((raw: string) => void) | null | undefined;
  const resolveForwarder = async (): Promise<
    ((raw: string) => void) | null
  > => {
    if (forwarder !== undefined) return forwarder;
    if (forwardSetCookie) {
      forwarder = forwardSetCookie;
      return forwarder;
    }
    try {
      // @tanstack/react-start is an optional RUNTIME peer resolved in the
      // consuming app (every Omni app has it), not a providers build dependency,
      // so providers deliberately carries no types for it
      const server = await import(
        // @ts-expect-error optional runtime peer, no types in providers
        "@tanstack/react-start/server"
      );
      forwarder = hostSetCookieForwarder(server);
    } catch {
      forwarder = null;
    }
    return forwarder;
  };

  // Forward every raw Set-Cookie Better Auth emitted for a token call to the
  // consuming app's response. The rotated account cookie is CHUNKED, so all
  // headers (live chunks AND deletions) must be forwarded verbatim or the cookie
  // is corrupted.
  const forwardRotatedCookies = async (headers: Headers) => {
    const setCookies = headers.getSetCookie();
    if (setCookies.length === 0) return;
    const forward = await resolveForwarder();
    if (!forward) return;
    for (const setCookie of setCookies) {
      forward(setCookie);
    }
  };

  // Per-process cache of userinfo-hydrated organizations, keyed by the OIDC
  // subject. Spares the IDP a userinfo round-trip on every request once tokens
  // carry org ids only. Not a cookie (org lists are unbounded -> HTTP 431), so
  // this lives in memory with a short TTL; staleness is bounded and only
  // affects display fields (authz still flows through the token's org ids).
  // Shared with apps that read the ID token directly via the same hydrator
  const orgHydrator = createOrganizationHydrator({
    fetchUserInfo:
      typeof oidc.fetchUserInfo === "function"
        ? (token) => oidc.fetchUserInfo(token)
        : undefined,
    ttlMs: orgCacheTtlMs,
    now,
    logPrefix,
  });

  // Single-flight the token refresh per session. An SSR page load fires many
  // parallel requests carrying the SAME session cookie; without deduping, each
  // one independently refreshes the single-use OAuth token, and all but the
  // winner present a just-rotated token -> the IDP treats it as reuse and the
  // user is logged out in a burst. Sharing one in-flight refresh per session
  // collapses the burst to a single rotation. Keyed by the BA session token;
  // entries are removed as soon as the refresh settles.
  const refreshInFlight = new Map<string, Promise<TokenResult | null>>();

  return async function getAuth(
    request: Request,
    opts?: GetAuthOptions,
  ): Promise<GetAuthSession | null> {
    // Bypass the in-memory org cache for this request so the userinfo-hydrated
    // organization list is re-fetched live. Used by list surfaces (e.g. a
    // "Workspaces" page) that must reflect a workspace just created in the
    // account portal, instead of waiting out the display cache's TTL. The fresh
    // result is still written back to the cache, so a subsequent normal request
    // reads the updated list rather than the stale one.
    const forceRefreshOrgs = opts?.forceRefreshOrgs ?? false;
    try {
      const session = await authApi.getSession({
        headers: request.headers,
      });

      if (!session) return null;

      let accessToken: string | undefined;
      // Organizations are unbounded and must never be cached in a cookie (that
      // bloated request headers past the server limit -> HTTP 431 for multi-org
      // users). They are re-derived from the verified ID token on every request
      let organizations: OrganizationClaim[] = [];

      // Access custom session properties added by customSession plugin
      const customUser = session.user as typeof session.user & {
        rowId?: string | null;
        identityProviderId?: string | null;
      };
      let identityProviderId = customUser.identityProviderId;
      let rowId: string | undefined = customUser.rowId ?? undefined;

      // Set when userinfo refuses the access token: the sign-in has ended
      let tokenRejected = false;
      let idpSessionHash: string | undefined;

      // A cached identityProviderId is the marker that getAuth previously wrote
      // the cache for this session, so trust it to skip a redundant rowId
      // resolve. Organizations are intentionally not part of the cache.
      const hasCachedData = !!identityProviderId;

      // Get tokens from Gatekeeper via Better Auth. Concurrent requests for the
      // same session share one refresh (single-flight) so a page-load burst
      // never races refresh-token rotation against itself.
      const sessionKey =
        (session.session?.token as string | undefined) ?? session.user.id;
      try {
        let inFlight = refreshInFlight.get(sessionKey);
        if (!inFlight) {
          inFlight = ensureFreshAccessToken({
            getAccessToken: async () => {
              try {
                // returnHeaders exposes the rotated (chunked) account cookie
                // Better Auth's internal refresh emitted; forward it so the
                // browser persists the new refresh token
                const { headers, response } = await authApi.getAccessToken({
                  body: { useAccountCookie: true },
                  headers: request.headers,
                  returnHeaders: true,
                });

                await forwardRotatedCookies(headers);

                if (!response?.accessToken) {
                  console.warn(
                    `${logPrefix} getAccessToken returned no token`,
                    {
                      hasResult: !!response,
                    },
                  );
                }

                return response;
              } catch (err) {
                const body =
                  err && typeof err === "object" && "body" in err
                    ? (err as { body: unknown }).body
                    : undefined;
                console.error(`${logPrefix} getAccessToken failed:`, {
                  code:
                    body && typeof body === "object" && "code" in body
                      ? (body as { code: string }).code
                      : "unknown",
                  message: err instanceof Error ? err.message : String(err),
                });
                throw err;
              }
            },
            refreshToken: async () => {
              try {
                // Same rotation applies to the explicit refresh path (only hit
                // when getAccessToken returned no token): forward the rotated
                // account cookie so the browser persists the new refresh token
                const { headers, response } = await authApi.refreshToken({
                  body: { useAccountCookie: true },
                  headers: request.headers,
                  returnHeaders: true,
                });

                await forwardRotatedCookies(headers);

                return response;
              } catch (err) {
                console.error(
                  `${logPrefix} refreshToken failed:`,
                  err instanceof Error ? err.message : String(err),
                );
                throw err;
              }
            },
          }).finally(() => {
            refreshInFlight.delete(sessionKey);
          });
          refreshInFlight.set(sessionKey, inFlight);
        }
        const tokenResult = await inFlight;
        accessToken = tokenResult?.accessToken;

        if (!accessToken) {
          console.warn(`${logPrefix} No access token after refresh attempt`);
        }

        // Hydrate organizations from the OIDC UserInfo endpoint using the
        // access token. Per OIDC Core 5.3.2 the userinfo `sub` MUST match the
        // session subject before its claims are trusted, so a mismatch is
        // rejected. Cached per subject (TTL) to avoid a round-trip on every
        // request. Used both to enrich slim tokens and to recover orgs when a
        // refresh returns no id token.
        const orgsFromUserInfo = (
          expectedSub: string | null | undefined,
        ): Promise<OrganizationClaim[] | undefined> =>
          orgHydrator.hydrate(expectedSub, accessToken, {
            forceRefresh: forceRefreshOrgs,
            onRejected: () => {
              tokenRejected = true;
            },
          });

        // Extract claims from ID token (verified via OIDC discovery + JWKS)
        if (tokenResult?.idToken) {
          try {
            const payload = await oidc.verifyIdToken(tokenResult.idToken);

            if (!identityProviderId) {
              identityProviderId = payload.sub ?? null;
            }

            // The identity provider session the tokens were issued under, as
            // a fingerprint the browser can compare with the identity
            // provider's current session (never the raw id)
            if (typeof payload.sid === "string" && payload.sid) {
              idpSessionHash = await hashIdpSession(payload.sid);
            }

            // Organizations come straight from the freshly verified token, so
            // claim changes (org logo, membership) propagate on the next token
            // refresh. A token issued without the `organization` scope omits the
            // claim entirely (readOrgClaims -> undefined); leave orgs as-is in
            // that case rather than wiping them to an empty array.
            const tokenOrgs = readOrgClaims(payload);
            if (tokenOrgs !== undefined) {
              organizations = tokenOrgs;
            }

            // Slim-token hydration: once the issuer drops the rich org list from
            // tokens (carrying only `{ id }` to keep request headers bounded),
            // the claim lacks display fields. Hydrate the full shape from
            // userinfo so UIs keep names/logos/roles/teams. Rich tokens are used
            // as-is (no extra round-trip), so this is a no-op until the issuer
            // slims the claim. A token without the org scope (undefined) is left
            // alone — userinfo would not carry it either.
            const needsHydration =
              organizations.length > 0 &&
              isSlimOrganizationClaim(organizations);

            if (needsHydration) {
              const hydrated = await orgsFromUserInfo(
                identityProviderId ?? payload.sub,
              );
              if (hydrated !== undefined) organizations = hydrated;
            }
          } catch (jwtError) {
            // Log the message only: a jose claim-validation error carries the
            // full decoded token payload (email, name) as an own property, which
            // logging the error object would serialize
            console.error(
              `${logPrefix} JWT verification failed:`,
              jwtError instanceof Error ? jwtError.message : String(jwtError),
            );
          }
        }

        // No id token (e.g. a refresh that did not re-issue one), or a token
        // that carried no org claim: recover organizations from userinfo so the
        // dashboard does not lose every workspace after a token refresh (the id
        // token is only issued at login, not on the refresh-token grant).
        if (organizations.length === 0 && !tokenRejected) {
          const recovered = await orgsFromUserInfo(identityProviderId);
          if (recovered !== undefined) organizations = recovered;
        }

        // The identity provider refused the access token: the sign-in ended
        // (signed out, revoked, or its identity provider session is gone).
        // Not a refresh race, since the token was handed out as unexpired.
        // Drop the dead token and the workspaces read with it so the app
        // never acts with it or shows a signed-in page with no workspaces
        if (tokenRejected) {
          accessToken = undefined;
          organizations = [];
        }

        // Retry rowId resolution whenever it is still missing, even for an
        // already-cached session. The cache cookie is keyed on
        // identityProviderId, so a session cached before rowId resolved (the
        // API user did not exist yet, or a transient resolver failure) would
        // otherwise have hasCachedData=true forever and never re-attempt,
        // stranding the user until the cookie expired. Resolving on cache hit
        // makes rowId self-healing across requests without forcing re-auth.
        const needsRowId =
          !!resolveRowId && rowId === undefined && !!accessToken;

        // Write cache on first successful token decode (cache miss path), or
        // when retrying rowId resolution for an already-cached session.
        // Gate on identity only: an authenticated user with no organizations
        // must still be cached so rowId resolves and we stop re-verifying.
        if (identityProviderId && (!hasCachedData || needsRowId)) {
          if (resolveRowId && accessToken && rowId === undefined) {
            try {
              const resolved = await resolveRowId({
                identityProviderId,
                accessToken,
                user: session.user as ResolveRowIdParams["user"],
              });
              if (resolved) rowId = resolved;
            } catch (resolveErr) {
              console.error(
                `${logPrefix} resolveRowId failed:`,
                resolveErr instanceof Error
                  ? resolveErr.message
                  : String(resolveErr),
              );
            }
          }

          const encrypted = await authCache.encrypt({
            ...(rowId !== undefined ? { rowId } : {}),
            identityProviderId,
          });
          setCookie(authCache.cookieName, encrypted, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: authCache.cookieTtlSeconds,
          });
        }
      } catch (err) {
        // A failed token refresh must NOT tear down a still-valid session. The
        // BA session (getSession above) is intact; the refresh may have failed
        // only because a concurrent SSR request already rotated the single-use
        // refresh token. Signing out here logged users out in bursts on every
        // app re-open. Degrade instead: serve the session without a fresh
        // access token (`authStatus: "degraded"`). The browser checks once
        // more and then restores a genuinely dead sign-in (useIdentitySync),
        // without punishing the benign rotation race.
        if (isInvalidGrant(err)) {
          console.warn(
            `${logPrefix} Token refresh failed (likely a rotation race); serving session without a fresh access token`,
          );
        } else {
          console.error(
            `${logPrefix} Token fetch error:`,
            err instanceof Error ? err.message : String(err),
          );
        }
      }

      // Recover identityProviderId from the persisted OAuth account when the
      // token flow could not supply it. identityProviderId (the OIDC `sub`) is
      // read from the auth-cache cookie or, failing that, a freshly decoded id
      // token. A degraded session (refresh-grant failure above) mints no fresh
      // token, so once the cache cookie expires the id is null and every
      // id-dependent surface breaks fleet-wide (owner/admin controls hide,
      // vote/comment ownership, profile links). Better Auth persists the `sub`
      // as the OAuth account's `accountId`, readable from the session cookie
      // alone (no access token), so read it back as the durable fallback. Then
      // cache it so later requests skip the lookup and regain `hasCachedData`.
      if (
        !identityProviderId &&
        typeof authApi.listUserAccounts === "function"
      ) {
        try {
          const accounts = await authApi.listUserAccounts({
            headers: request.headers,
          });
          const recoveredSub = accounts?.find(
            (account) => account.providerId === providerId,
          )?.accountId;
          if (recoveredSub) {
            identityProviderId = recoveredSub;
            try {
              const encrypted = await authCache.encrypt({
                ...(rowId !== undefined ? { rowId } : {}),
                identityProviderId,
              });
              setCookie(authCache.cookieName, encrypted, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                path: "/",
                maxAge: authCache.cookieTtlSeconds,
              });
            } catch (cacheErr) {
              console.error(
                `${logPrefix} Failed to cache recovered identityProviderId:`,
                cacheErr instanceof Error ? cacheErr.message : String(cacheErr),
              );
            }
          }
        } catch (accountErr) {
          console.error(
            `${logPrefix} Failed to recover identityProviderId from account:`,
            accountErr instanceof Error
              ? accountErr.message
              : String(accountErr),
          );
        }
      }

      // Never pass the session token on: apps serialize this result into the
      // page, and the token is the value of the httpOnly session cookie
      const {
        token: _token,
        ipAddress: _ipAddress,
        userAgent: _userAgent,
        ...sessionRow
      } = session.session as Record<string, unknown>;

      const authStatus: AuthStatus = tokenRejected
        ? "ended"
        : accessToken
          ? "active"
          : "degraded";

      return {
        ...session,
        session: sessionRow,
        accessToken,
        authStatus,
        ...(idpSessionHash ? { idpSessionHash } : {}),
        organizations,
        user: {
          ...session.user,
          ...(rowId !== undefined ? { rowId } : {}),
          identityProviderId,
        },
      } as GetAuthSession;
    } catch (error) {
      console.error(
        "Failed to get auth session:",
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  };
}

export type {
  BetterAuthApi,
  GetAuthConfig,
  GetAuthOptions,
  GetAuthSession,
  ResolveRowIdFn,
  ResolveRowIdParams,
  SetCookieFn,
};
export { createGetAuth };
