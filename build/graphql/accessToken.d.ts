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
     * access tokens (validated by userinfo) are accepted
     */
    audience?: string | readonly string[];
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
};
type VerifiedAccessToken = {
    /** Userinfo claims for the token, the authoritative identity */
    claims: UserInfoClaims;
    /** Verified JWT payload, or null for an opaque token */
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
};
/** Whether a bearer token is a JWT (three dot-separated parts) */
declare const isJwtFormat: (token: string) => boolean;
/**
 * Create a verifier for bearer access tokens issued by Gatekeeper, the shared
 * resource-server check every Omni API should use: JWKS signature, issuer and
 * audience for a JWT, userinfo for every token (with a 30 second cache), and
 * ID tokens refused
 * @param config - Identity provider URLs and the API's accepted audiences
 */
declare const createAccessTokenVerifier: (config: AccessTokenVerifierConfig) => AccessTokenVerifier;
export type { AccessTokenVerifier, AccessTokenVerifierConfig, VerifiedAccessToken, };
export { ACCESS_TOKEN_ERROR, createAccessTokenVerifier, isJwtFormat };
