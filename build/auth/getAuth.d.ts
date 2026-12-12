import type { AuthCache } from "./cache";
import type { OidcClient } from "./oidc";
import type { AuthStatus } from "./sessionStatus";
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
        body: {
            useAccountCookie: true;
        };
        headers: Headers;
    }): Promise<BetterAuthTokenBody | null>;
    (opts: {
        body: {
            useAccountCookie: true;
        };
        headers: Headers;
        returnHeaders: true;
    }): Promise<{
        headers: Headers;
        response: BetterAuthTokenBody | null;
    }>;
};
/**
 * Minimal Better Auth API surface required by `createGetAuth`.
 * Apps pass their BA instance and the factory uses only these methods,
 * keeping providers decoupled from Better Auth's full type surface.
 */
type BetterAuthApi = {
    getSession: (opts: {
        headers: Headers;
    }) => Promise<{
        user: {
            id: string;
            [key: string]: any;
        };
        [key: string]: any;
    } | null>;
    getAccessToken: BetterAuthTokenFn;
    refreshToken: BetterAuthTokenFn;
    signOut: (opts: {
        headers: Headers;
    }) => Promise<unknown>;
    /**
     * List the OAuth/credential accounts linked to the session user. OPTIONAL so a
     * host that does not expose it still type-checks; when present, `getAuth` uses
     * it to recover `identityProviderId` from the persisted OAuth account in a
     * degraded session (see the recovery note below). Better Auth's
     * `auth.api.listUserAccounts` matches this shape.
     */
    listUserAccounts?: (opts: {
        headers: Headers;
    }) => Promise<Array<{
        providerId: string;
        accountId: string;
        [k: string]: any;
    }>>;
};
type SetCookieFn = (name: string, value: string, options: {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "lax" | "strict" | "none";
    path?: string;
    maxAge?: number;
}) => void;
type ResolveRowIdParams = {
    /** OIDC `sub` claim — stable identity-provider user identifier */
    identityProviderId: string;
    /** Fresh access token for calling the consuming app's API */
    accessToken: string;
    /** Better Auth user record (includes `id`, `email`, plugin fields) */
    user: {
        id: string;
        email: string;
        [key: string]: unknown;
    };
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
        [key: string]: any;
    };
    /**
     * The session row without its token, IP, or user agent: apps hand this
     * result to the browser, and the token is the httpOnly cookie's value
     */
    session: {
        id: string;
        expiresAt: Date | string;
        [key: string]: any;
    };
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
declare function createGetAuth(config: GetAuthConfig): (request: Request, opts?: GetAuthOptions) => Promise<GetAuthSession | null>;
export type { BetterAuthApi, GetAuthConfig, GetAuthOptions, GetAuthSession, ResolveRowIdFn, ResolveRowIdParams, SetCookieFn, };
export { createGetAuth };
