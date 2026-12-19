import type { JWTVerifyGetKey } from "jose";
import type { VerifyAccessTokenConfig } from "./jwt";
import type { UserInfoClaims } from "./types";
/** A first-party OAuth client the API introspects opaque tokens as */
type IntrospectionClient = {
    clientId: string;
    clientSecret: string;
};
/**
 * Check opaque tokens by RFC 7662 introspection. Gatekeeper reports an opaque
 * token active only to the client it was issued to, so authenticating as the
 * API's own first-party client(s) refuses every other client's token
 */
type OpaqueTokenIntrospection = {
    introspection: {
        /** The API's first-party client(s), tried in order */
        clients: readonly IntrospectionClient[];
        /** Introspection endpoint (defaults to `${authBaseUrl}/oauth2/introspect`) */
        url?: string;
    };
};
/**
 * How an opaque (non-JWT) access token is checked. Gatekeeper mints an opaque
 * token only for a token request that names no RFC 8707 resource, which today
 * means a first-party client registered without one
 * - `"userinfo"` (default): accepted when userinfo answers for it
 * - `"refuse"`: refused, for an API whose clients all get JWT access tokens
 * - `{ introspection }`: accepted only when issued to one of the API's own
 *   first-party clients (see `OpaqueTokenIntrospection`)
 */
type OpaqueTokenRule = "userinfo" | "refuse" | OpaqueTokenIntrospection;
type ResolveAccessTokenConfig = VerifyAccessTokenConfig & {
    /** Userinfo endpoint URL (e.g. https://identity.omni.dev/oauth2/userinfo) */
    userinfoUrl: string;
    /**
     * Audiences this API accepts on a JWT access token: its RFC 8707 resource,
     * e.g. `https://api.example.omni.dev`. A JWT whose `aud` names none of them
     * is refused, never retried against userinfo, which refuses tokens minted for
     * another API or for an MCP server, and ID tokens. An API whose clients get
     * no JWT yet still sets its own API URL, so it refuses every other API's JWT.
     * A value that names nothing (`""`, `[]`) refuses every JWT. Omitting it is
     * deprecated: it accepts any Gatekeeper JWT and logs a warning, and a later
     * release refuses every JWT instead. A string may list several, separated
     * by commas
     */
    audience?: string | readonly string[];
    /**
     * JWS algorithms a JWT access token may be signed with (defaults to
     * `["EdDSA"]`, the only one Gatekeeper uses)
     */
    algorithms?: readonly string[];
    /** How an opaque access token is checked (defaults to `"userinfo"`) */
    opaqueTokens?: OpaqueTokenRule;
    /** Key set override (tests, or a key set the caller already holds) */
    jwks?: JWTVerifyGetKey;
    /** Fetch override (tests) */
    fetch?: typeof fetch;
};
/** Let the next call without an audience warn again (tests) */
declare const resetMissingAudienceWarning: () => void;
/**
 * Fetch user claims from the IDP's userinfo endpoint.
 * Validates opaque tokens and enriches JWT claims.
 */
declare function fetchUserInfo(token: string, userinfoUrl: string, doFetch?: typeof fetch): Promise<UserInfoClaims>;
/**
 * Resolve an access token into user claims.
 *
 * - JWT (3 dot-separated parts): verified locally via JWKS (signature, issuer,
 *   expiry), then its `aud` must name one of `audience` and it must carry a
 *   `scope` claim. A refused JWT is never retried against userinfo
 * - Opaque: checked per `opaqueTokens` (userinfo by default)
 *
 * Every accepted token is then resolved through userinfo, which refuses a
 * revoked token, and a JWT's subject must match the userinfo subject.
 *
 * @param token - Raw access token string
 * @param config - Auth service URLs, accepted audiences and the opaque token rule
 * @returns User claims from the IDP
 * @throws {AccessTokenRefusedError} When the token is not for this API
 * @throws {UserInfoError} When userinfo (or introspection) answers with an error
 */
declare function resolveAccessToken(token: string, config: ResolveAccessTokenConfig): Promise<UserInfoClaims>;
export type { IntrospectionClient, OpaqueTokenIntrospection, OpaqueTokenRule, ResolveAccessTokenConfig, };
export { fetchUserInfo, resetMissingAudienceWarning, resolveAccessToken };
