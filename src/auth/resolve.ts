import { decodeProtectedHeader, jwtVerify } from "jose";

import {
  ACCESS_TOKEN_REFUSAL,
  AccessTokenRefusedError,
} from "./accessTokenRefused";
import { getJWKS } from "./jwt";
import { UserInfoError } from "./userInfoError";

import type { JWTPayload, JWTVerifyGetKey } from "jose";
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
   * Leaving it empty is deprecated: it accepts any Gatekeeper JWT and logs a
   * warning, and a later release refuses every JWT instead
   */
  audience: string | readonly string[];
  /** How an opaque access token is checked (defaults to `"userinfo"`) */
  opaqueTokens?: OpaqueTokenRule;
  /** Key set override (tests, or a key set the caller already holds) */
  jwks?: JWTVerifyGetKey;
  /** Fetch override (tests) */
  fetch?: typeof fetch;
};

/** Compare URLs and identifiers without a trailing slash */
const normalize = (value: string): string => value.replace(/\/+$/, "");

/** Accepted audiences, normalized, empty values dropped */
const toAudiences = (
  audience: string | readonly string[] | undefined,
): string[] =>
  (typeof audience === "string" ? [audience] : [...(audience ?? [])])
    .map(normalize)
    .filter((value) => value.length > 0);

let warnedMissingAudience = false;

/**
 * Fetch user claims from the IDP's userinfo endpoint.
 * Validates opaque tokens and enriches JWT claims.
 */
async function fetchUserInfo(
  token: string,
  userinfoUrl: string,
  doFetch: typeof fetch = fetch,
): Promise<UserInfoClaims> {
  const response = await doFetch(userinfoUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new UserInfoError(
      `Userinfo request failed: ${response.status}`,
      response.status,
    );
  }

  return response.json();
}

/**
 * Verify a JWT access token: signature, issuer and expiry, then an accepted
 * audience and a `scope` claim (an ID token carries none)
 */
async function verifyJwtAccessToken(
  token: string,
  config: ResolveAccessTokenConfig,
  audiences: readonly string[],
): Promise<JWTPayload> {
  // RFC 9068 access tokens may carry `typ: at+jwt`; any other explicit token
  // type is not an access token
  const { typ } = decodeProtectedHeader(token);
  if (typ !== undefined && !/^(at\+)?jwt$/i.test(typ)) {
    throw new AccessTokenRefusedError(
      `Unexpected token type ${typ}`,
      ACCESS_TOKEN_REFUSAL.notAccessToken,
    );
  }

  const { payload } = await jwtVerify(
    token,
    config.jwks ?? getJWKS(config.authBaseUrl),
    { issuer: config.issuer ?? config.authBaseUrl },
  );

  if (!payload.sub) {
    throw new Error("Missing required 'sub' claim");
  }

  // Deprecated: no audience configured keeps the old issuer-only check
  if (audiences.length === 0) return payload;

  const tokenAudiences = (
    Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  )
    .filter((value): value is string => typeof value === "string")
    .map(normalize);
  if (!tokenAudiences.some((value) => audiences.includes(value))) {
    throw new AccessTokenRefusedError(
      "Access token audience is not accepted by this API",
      ACCESS_TOKEN_REFUSAL.invalidAudience,
    );
  }

  if (typeof payload.scope !== "string") {
    throw new AccessTokenRefusedError(
      "Token is not an access token",
      ACCESS_TOKEN_REFUSAL.notAccessToken,
    );
  }

  return payload;
}

/**
 * Introspect an opaque token as each of the API's clients in turn, refusing it
 * unless one of them sees it active
 * @returns The introspected subject, when Gatekeeper reports one
 */
async function introspectOpaqueToken(
  token: string,
  rule: OpaqueTokenIntrospection["introspection"],
  config: ResolveAccessTokenConfig,
): Promise<string | undefined> {
  const url = rule.url ?? `${normalize(config.authBaseUrl)}/oauth2/introspect`;
  const doFetch = config.fetch ?? fetch;

  for (const client of rule.clients) {
    const response = await doFetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${client.clientId}:${client.clientSecret}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        token,
        token_type_hint: "access_token",
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new UserInfoError(
        `Introspection request failed: ${response.status}`,
        // Our own client credentials being refused is a server problem, not
        // the caller's token
        response.status === 401 ? 500 : response.status,
      );
    }

    const result = (await response.json()) as {
      active?: boolean;
      sub?: string;
    };
    if (result.active === true) return result.sub;
  }

  throw new AccessTokenRefusedError(
    "Access token was not issued to this API's client",
    ACCESS_TOKEN_REFUSAL.inactive,
  );
}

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
async function resolveAccessToken(
  token: string,
  config: ResolveAccessTokenConfig,
): Promise<UserInfoClaims> {
  const audiences = toAudiences(config.audience);

  if (audiences.length === 0 && !warnedMissingAudience) {
    warnedMissingAudience = true;
    console.warn(
      "[auth] resolveAccessToken called without an audience: any Gatekeeper JWT is accepted, including tokens minted for other APIs. Set `audience` to this API's resource; a later release refuses every JWT when it is unset",
    );
  }

  const isJwt = token.split(".").length === 3;
  let expectedSub: string | undefined;

  if (isJwt) {
    expectedSub = (await verifyJwtAccessToken(token, config, audiences)).sub;
  } else {
    const rule = config.opaqueTokens ?? "userinfo";

    if (rule === "refuse") {
      throw new AccessTokenRefusedError(
        "This API accepts only JWT access tokens",
        ACCESS_TOKEN_REFUSAL.opaqueRefused,
      );
    }

    if (rule !== "userinfo") {
      expectedSub = await introspectOpaqueToken(
        token,
        rule.introspection,
        config,
      );
    }
  }

  const claims = await fetchUserInfo(token, config.userinfoUrl, config.fetch);

  // OIDC Core 5.3.2: userinfo must describe the token's own subject
  if (expectedSub !== undefined && claims.sub !== expectedSub) {
    throw new AccessTokenRefusedError(
      "Userinfo subject does not match the token",
      ACCESS_TOKEN_REFUSAL.subjectMismatch,
    );
  }

  return claims;
}

export type {
  IntrospectionClient,
  OpaqueTokenIntrospection,
  OpaqueTokenRule,
  ResolveAccessTokenConfig,
};
export { fetchUserInfo, resolveAccessToken };
