import { createRemoteJWKSet, jwtVerify } from "jose";

import type { UserInfoClaims } from "./types";

type VerifyAccessTokenConfig = {
  /** Base URL of the auth service (for JWKS endpoint) */
  authBaseUrl: string;
  /** Expected issuer claim (defaults to authBaseUrl) */
  issuer?: string;
};

type VerifyJwtAccessTokenConfig = VerifyAccessTokenConfig & {
  /**
   * Audiences this API accepts; a JWT whose `aud` names none of them is
   * refused. Unset keeps the old issuer-only check, which accepts a token
   * minted for any API
   */
  audience?: string | string[];
};

/** Cached JWKS instances by auth base URL */
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Get or create a JWKS instance for the given auth base URL.
 * jose handles internal JWKS caching and rotation.
 */
function getJWKS(authBaseUrl: string): ReturnType<typeof createRemoteJWKSet> {
  let jwks = jwksCache.get(authBaseUrl);

  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${authBaseUrl}/.well-known/jwks.json`));
    jwksCache.set(authBaseUrl, jwks);
  }

  return jwks;
}

/**
 * Verify a JWT access token using JWKS.
 * Fetches the signing key from the auth service's JWKS endpoint.
 * @deprecated Use `createOidcClient` from `./oidc` instead, which adds
 * OIDC discovery, configurable JWKS caching, and `verifyIdToken`
 * @param token - Raw JWT string
 * @param config - JWKS verification config
 * @returns Verified JWT claims including organization membership
 * @throws When token is invalid or JWKS endpoint is unreachable
 */
async function verifyAccessToken(
  token: string,
  config: VerifyJwtAccessTokenConfig,
): Promise<UserInfoClaims> {
  const jwks = getJWKS(config.authBaseUrl);

  const { payload } = await jwtVerify(token, jwks, {
    issuer: config.issuer ?? config.authBaseUrl,
    ...(config.audience ? { audience: config.audience } : {}),
  });

  if (!payload.sub) {
    throw new Error("Missing required 'sub' claim");
  }

  return payload as UserInfoClaims;
}

export type { VerifyAccessTokenConfig, VerifyJwtAccessTokenConfig };
export { getJWKS, verifyAccessToken };
