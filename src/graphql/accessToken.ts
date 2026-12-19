import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from "jose";

import {
  hasAcceptedAudience,
  hasScopeClaim,
  isAccessTokenType,
  isTokenFault,
  normalizeIdentifier,
  toAudienceList,
} from "../auth/accessTokenChecks";
import { AuthenticationError, createAuthQueryClient } from "./authentication";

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
const ACCESS_TOKEN_ERROR = {
  invalidToken: "INVALID_TOKEN",
  invalidAudience: "INVALID_TOKEN_AUDIENCE",
  notAccessToken: "NOT_AN_ACCESS_TOKEN",
  userinfoRejected: "USERINFO_REJECTED",
  userinfoUnavailable: "USERINFO_UNAVAILABLE",
  subjectMismatch: "SUBJECT_MISMATCH",
} as const;

/**
 * How long after a token was last verified its claims may be served while
 * userinfo cannot answer (also bounded by the query client's `gcTime`)
 */
const OUTAGE_GRACE_MS = 5 * 60_000;

/** Whether a bearer token is a JWT (three dot-separated parts) */
const isJwtFormat = (token: string): boolean => token.split(".").length === 3;

/**
 * Create a verifier for bearer access tokens issued by Gatekeeper, the shared
 * resource-server check every Omni API should use: JWKS signature, issuer and
 * audience for a JWT, userinfo for every token (with a 30 second cache), and
 * ID tokens refused
 * @param config - Identity provider URLs and the API's accepted audiences
 */
const createAccessTokenVerifier = (
  config: AccessTokenVerifierConfig,
): AccessTokenVerifier => {
  const baseUrl = normalizeIdentifier(config.authBaseUrl);
  const issuer = config.issuer ?? baseUrl;
  const userinfoUrl = config.userinfoUrl ?? `${baseUrl}/oauth2/userinfo`;
  const audiences = toAudienceList(config.audience ?? []);
  const queryClient = config.queryClient ?? createAuthQueryClient();
  const doFetch = config.fetch ?? fetch;

  let jwks: JWTVerifyGetKey | undefined = config.jwks;
  const getJwks = (): JWTVerifyGetKey => {
    jwks ??= createRemoteJWKSet(new URL(config.jwksUrl ?? `${baseUrl}/jwks`));
    return jwks;
  };

  /** Verify a JWT access token locally, refusing ID tokens and other APIs' tokens */
  const verifyJwt = async (token: string): Promise<JWTPayload> => {
    if (audiences.length === 0) {
      throw new AuthenticationError(
        "This API accepts no JWT access tokens",
        ACCESS_TOKEN_ERROR.invalidAudience,
      );
    }

    let typ: string | undefined;
    try {
      ({ typ } = decodeProtectedHeader(token));
    } catch {
      throw new AuthenticationError(
        "Access token is malformed",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    if (!isAccessTokenType(typ)) {
      throw new AuthenticationError(
        `Unexpected token type ${typ}`,
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, getJwks(), { issuer }));
    } catch (err) {
      // A key set the identity provider cannot serve is an outage, not a bad
      // token, so it must not sign anyone out
      if (!isTokenFault(err)) {
        throw new AuthenticationError(
          "Identity provider signing keys are unavailable",
          ACCESS_TOKEN_ERROR.userinfoUnavailable,
        );
      }

      throw new AuthenticationError(
        "Access token signature, issuer or expiry is invalid",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    if (!payload.sub) {
      throw new AuthenticationError(
        "Missing required 'sub' claim",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    if (!hasAcceptedAudience(payload, audiences)) {
      throw new AuthenticationError(
        "Access token audience is not accepted by this API",
        ACCESS_TOKEN_ERROR.invalidAudience,
      );
    }

    // An ID token never carries `scope`; an access token always does. This
    // holds even if an OAuth client id were ever equal to a resource URL
    if (!hasScopeClaim(payload)) {
      throw new AuthenticationError(
        "Token is not an access token",
        ACCESS_TOKEN_ERROR.notAccessToken,
      );
    }

    return payload;
  };

  const fetchClaims = async (token: string): Promise<UserInfoClaims> => {
    let response: Response;
    try {
      response = await doFetch(userinfoUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AuthenticationError(
        "Userinfo is unreachable",
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    }

    // Only a 5xx or a 429 means userinfo could not answer; any other failure
    // is a refusal, so the outage grace fails closed
    if (response.status >= 500 || response.status === 429) {
      throw new AuthenticationError(
        `Userinfo request failed (${response.status})`,
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    }

    if (!response.ok) {
      throw new AuthenticationError(
        `Userinfo refused the token (${response.status})`,
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );
    }

    const claims = (await response.json()) as UserInfoClaims;

    if (typeof claims?.sub !== "string" || claims.sub.length === 0) {
      throw new AuthenticationError(
        "Userinfo returned no subject",
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );
    }

    return claims;
  };

  const queryKey = (accessToken: string) =>
    ["UserInfo", { accessToken }] as const;

  const getCachedClaims = (token: string): UserInfoClaims | undefined =>
    queryClient.getQueryData<UserInfoClaims>(queryKey(token));

  /**
   * Read userinfo through the cache. `fetchQuery` refetches once the claims
   * are stale, so a revoked token stops resolving within 30 seconds. When
   * userinfo cannot answer (5xx, 429, network) the token's last verified
   * claims are reused for up to `OUTAGE_GRACE_MS` while the cache still holds
   * them, so an identity provider blip does not sign everyone out. A refusal
   * (401/403) is never papered over: the token's cached claims are dropped, so
   * a later outage cannot bring them back
   */
  const readClaims = async (token: string): Promise<UserInfoClaims> => {
    try {
      return await queryClient.fetchQuery({
        queryKey: queryKey(token),
        queryFn: () => fetchClaims(token),
      });
    } catch (err) {
      const unavailable =
        err instanceof AuthenticationError &&
        err.code === ACCESS_TOKEN_ERROR.userinfoUnavailable;

      if (!unavailable) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
        throw err;
      }

      const state = queryClient.getQueryState<UserInfoClaims>(queryKey(token));
      if (
        state?.data !== undefined &&
        Date.now() - state.dataUpdatedAt <= OUTAGE_GRACE_MS
      ) {
        console.warn(
          "[auth] Identity provider unavailable, serving the token's last verified claims",
        );
        return state.data;
      }

      throw err;
    }
  };

  const verify = async (token: string): Promise<VerifiedAccessToken> => {
    const jwt = isJwtFormat(token) ? await verifyJwt(token) : null;
    const claims = await readClaims(token);

    // OIDC Core 5.3.2: userinfo must describe the token's own subject
    if (jwt && jwt.sub !== claims.sub) {
      throw new AuthenticationError(
        "Userinfo subject does not match the token",
        ACCESS_TOKEN_ERROR.subjectMismatch,
      );
    }

    return { claims, jwt };
  };

  return { verify, getCachedClaims, queryClient };
};

export type {
  AccessTokenVerifier,
  AccessTokenVerifierConfig,
  VerifiedAccessToken,
};
export { ACCESS_TOKEN_ERROR, createAccessTokenVerifier, isJwtFormat };
