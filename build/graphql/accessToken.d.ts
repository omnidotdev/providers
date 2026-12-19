import type { QueryClient } from "@tanstack/query-core";
import type { JWTPayload, JWTVerifyGetKey } from "jose";
import type { UserInfoClaims } from "../auth/types";
type AccessTokenVerifierConfig = {
    /**
     * Base URL of the identity provider (e.g. https://identity.omni.dev). Also
     * the expected issuer unless `issuer` is set
     */
    authBaseUrl: string;
    /** Expected `iss` claim of a JWT access token (defaults to `authBaseUrl`) */
    issuer?: string;
    /**
     * Audiences this API accepts on a JWT access token: its registered RFC 8707
     * resource(s), e.g. `https://api.example.omni.dev`. A JWT whose `aud` names
     * none of them is refused, which refuses ID tokens (their `aud` is an OAuth
     * client id) and access tokens minted for another API. Unset or empty means
     * the API has no registered resource: every JWT is refused and only opaque
     * access tokens (validated by userinfo) are accepted. A string may list
     * several, separated by commas (an `AUTH_AUDIENCE` env value as is)
     */
    audience?: string | readonly string[];
    /**
     * JWS algorithms a JWT access token may be signed with (defaults to
     * `["EdDSA"]`, the only one Gatekeeper uses)
     */
    algorithms?: readonly string[];
    /** Userinfo endpoint (defaults to `${authBaseUrl}/oauth2/userinfo`) */
    userinfoUrl?: string;
    /** JWKS endpoint (defaults to `${authBaseUrl}/jwks`) */
    jwksUrl?: string;
    /**
     * Query client holding the userinfo cache (defaults to a new
     * `createAuthQueryClient()`, claims reused for at most 30 seconds). Pass the
     * one `createGetOrganizationClaimsFromCache` reads from to share the cache
     */
    queryClient?: QueryClient;
    /** Key set override (tests, or a key set the caller already holds) */
    jwks?: JWTVerifyGetKey;
    /** Fetch override (tests) */
    fetch?: typeof fetch;
    /**
     * The API's own first-party OAuth client ids (`AUTH_CLIENT_IDS`; a string is
     * split on commas). An opaque access token is accepted only when userinfo
     * names one of them as its issuing client (`azp`), which refuses another
     * product's token and a self-registered client's token. Gatekeeper sends
     * `azp` from gatekeeper-app-omni#307 on; before that deploy, `enforce` mode
     * refuses every opaque token. Unset or empty means no client: `enforce`
     * refuses every opaque token, unless `opaqueClients` is `"any"`
     */
    clientIds?: string | readonly string[];
    /**
     * `"any"` accepts an opaque access token from any client when `clientIds`
     * is empty, for an API with no sign-in client of its own whose callers
     * still send opaque tokens. Leave unset to refuse them in `enforce` mode
     */
    opaqueClients?: "any";
    /**
     * `enforce` (default) refuses every token the checks above refuse. `log`
     * is the rollout step: a token refused only by this API's policy (audience,
     * token type, `scope`, subject or client) is still accepted the old way
     * (signature and issuer, then userinfo) and a warning is logged once per
     * reason, audience and client. Expired, forged or malformed tokens and
     * userinfo refusals are refused in both modes. See `resolveAccessTokenMode`
     */
    mode?: AccessTokenMode;
    /**
     * Logger for the creation line and policy warnings (defaults to `console`).
     * `error`, when given, carries the creation error for an `enforce` verifier
     * that names no client; `warn` does otherwise
     */
    logger?: Pick<Console, "info" | "warn"> & Partial<Pick<Console, "error">>;
};
/** Whether the API refuses or only logs tokens its policy would refuse */
type AccessTokenMode = "log" | "enforce";
type VerifiedAccessToken = {
    /** Userinfo claims for the token, the authoritative identity */
    claims: UserInfoClaims;
    /**
     * The JWT payload, or null for an opaque token. Signature-verified, except
     * in `log` mode when the signing key was unavailable or unknown: then it is
     * decoded only (algorithm, issuer and validity period checked) and the
     * token was accepted by userinfo
     */
    jwt: JWTPayload | null;
};
type AccessTokenVerifier = {
    /**
     * Verify a bearer access token and resolve its userinfo claims. A JWT must
     * carry a valid signature, the expected issuer, an accepted audience and a
     * `scope` claim (access tokens only, never an ID token); every token, JWT or
     * opaque, must then be accepted by userinfo, so a revoked token (sign-out)
     * stops resolving within the cache window
     * @throws {AuthenticationError} When the token is refused or cannot be checked
     */
    verify: (token: string) => Promise<VerifiedAccessToken>;
    /** Userinfo claims already cached for a token by `verify`, if any */
    getCachedClaims: (token: string) => UserInfoClaims | undefined;
    /** The query client holding the userinfo cache */
    queryClient: QueryClient;
};
/** Error codes thrown by the verifier */
declare const ACCESS_TOKEN_ERROR: {
    readonly invalidToken: "INVALID_TOKEN";
    readonly invalidAudience: "INVALID_TOKEN_AUDIENCE";
    readonly notAccessToken: "NOT_AN_ACCESS_TOKEN";
    readonly userinfoRejected: "USERINFO_REJECTED";
    readonly userinfoUnavailable: "USERINFO_UNAVAILABLE";
    readonly subjectMismatch: "SUBJECT_MISMATCH";
    readonly invalidClient: "INVALID_TOKEN_CLIENT";
};
/**
 * Read an access token mode from config (e.g. `AUTH_AUDIENCE_MODE`). Unset
 * means `log`, with a warning (the rollout default); an unrecognized value also
 * means `log` with a warning naming it, so a typo never silently picks a mode
 * @param value - Raw config value
 * @param name - Config name for the warnings
 */
declare const resolveAccessTokenMode: (value: string | undefined, name?: string) => AccessTokenMode;
/** Whether a bearer token is a JWT (three dot-separated parts) */
declare const isJwtFormat: (token: string) => boolean;
/**
 * Create a verifier for bearer access tokens issued by Gatekeeper, the shared
 * resource-server check every Omni API should use: JWKS signature (EdDSA by
 * default), issuer and audience for a JWT, the API's own sign-in clients for an
 * opaque token, userinfo for every token (with a 30 second cache), and ID
 * tokens refused
 * @param config - Identity provider URLs and the API's accepted audiences
 */
declare const createAccessTokenVerifier: (config: AccessTokenVerifierConfig) => AccessTokenVerifier;
export type { AccessTokenMode, AccessTokenVerifier, AccessTokenVerifierConfig, VerifiedAccessToken, };
export { ACCESS_TOKEN_ERROR, createAccessTokenVerifier, isJwtFormat, resolveAccessTokenMode, };
