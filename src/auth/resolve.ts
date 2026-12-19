import { decodeProtectedHeader, jwtVerify } from "jose";

import {
  hasAcceptedAudience,
  hasScopeClaim,
  isAccessTokenType,
  isTokenFault,
  normalizeIdentifier,
  toAlgorithmList,
  toAudienceList,
} from "./accessTokenChecks";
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

/**
 * Accepted audiences, normalized. `null` only when no audience was passed at
 * all (the deprecated issuer-only path); a value that normalizes to nothing
 * (an unset env var, `""`, `"/"`) is an empty list, which refuses every JWT
 * rather than failing open
 */
const toAudiences = (
  audience: string | readonly string[] | undefined,
): string[] | null =>
  audience === undefined ? null : toAudienceList(audience);

let warnedMissingAudience = false;

/** Let the next call without an audience warn again (tests) */
const resetMissingAudienceWarning = (): void => {
  warnedMissingAudience = false;
};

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
  audiences: readonly string[] | null,
): Promise<JWTPayload> {
  let typ: string | undefined;
  try {
    ({ typ } = decodeProtectedHeader(token));
  } catch {
    throw new AccessTokenRefusedError(
      "Access token is malformed",
      ACCESS_TOKEN_REFUSAL.invalidToken,
    );
  }

  // Without an audience the deprecated path keeps its old behavior, which
  // never read the token type
  if (audiences !== null && !isAccessTokenType(typ)) {
    throw new AccessTokenRefusedError(
      `Unexpected token type ${typ}`,
      ACCESS_TOKEN_REFUSAL.invalidToken,
    );
  }

  // A configured audience that names nothing refuses every JWT
  if (audiences !== null && audiences.length === 0) {
    throw new AccessTokenRefusedError(
      "This API accepts no JWT access tokens",
      ACCESS_TOKEN_REFUSAL.invalidAudience,
    );
  }

  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(
      token,
      config.jwks ?? getJWKS(config.authBaseUrl),
      {
        issuer: config.issuer ?? config.authBaseUrl,
        algorithms: toAlgorithmList(config.algorithms),
      },
    ));
  } catch (err) {
    if (!isTokenFault(err)) throw err;

    throw new AccessTokenRefusedError(
      "Access token signature, issuer or expiry is invalid",
      ACCESS_TOKEN_REFUSAL.invalidToken,
    );
  }

  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    throw new AccessTokenRefusedError(
      "Missing required 'sub' claim",
      ACCESS_TOKEN_REFUSAL.invalidToken,
    );
  }

  // Deprecated: no audience configured keeps the old issuer-only check
  if (audiences === null) return payload;

  if (!hasAcceptedAudience(payload, audiences)) {
    throw new AccessTokenRefusedError(
      "Access token audience is not accepted by this API",
      ACCESS_TOKEN_REFUSAL.invalidAudience,
    );
  }

  if (!hasScopeClaim(payload)) {
    throw new AccessTokenRefusedError(
      "Token is not an access token",
      ACCESS_TOKEN_REFUSAL.notAccessToken,
    );
  }

  return payload;
}

/**
 * HTTP Basic credentials for a client, form-encoding the id and secret first
 * (RFC 6749 section 2.3.1). Built from UTF-8 bytes so `btoa` never throws
 */
const basicAuth = (client: IntrospectionClient): string => {
  const raw = `${encodeURIComponent(client.clientId)}:${encodeURIComponent(client.clientSecret)}`;

  return `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(raw)))}`;
};

/**
 * Introspect an opaque token as each of the API's clients in turn, refusing it
 * unless one of them sees it active. A client whose own credentials are
 * refused stops the loop with a 500: a misconfigured API should fail loudly,
 * not quietly refuse every token
 * @returns The introspected subject
 */
async function introspectOpaqueToken(
  token: string,
  rule: OpaqueTokenIntrospection["introspection"],
  config: ResolveAccessTokenConfig,
): Promise<string> {
  const url =
    rule.url ?? `${normalizeIdentifier(config.authBaseUrl)}/oauth2/introspect`;
  const doFetch = config.fetch ?? fetch;

  for (const client of rule.clients) {
    const response = await doFetch(url, {
      method: "POST",
      headers: {
        Authorization: basicAuth(client),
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
      client_id?: string;
    };

    // Gatekeeper already scopes the answer to the authenticating client; also
    // require the answer to name that client, and a subject so the userinfo
    // match always runs
    if (result.active === true && result.client_id === client.clientId) {
      if (typeof result.sub !== "string" || result.sub.length === 0) {
        throw new AccessTokenRefusedError(
          "Introspection returned no subject",
          ACCESS_TOKEN_REFUSAL.inactive,
        );
      }
      return result.sub;
    }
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

  if (audiences === null && !warnedMissingAudience) {
    warnedMissingAudience = true;
    console.warn(
      "[auth] resolveAccessToken called without an audience: any Gatekeeper JWT is accepted, including tokens minted for other APIs. Set `audience` to this API's resource; a later release refuses every JWT when it is unset",
    );
  }

  const isJwt = token.split(".").length === 3;
  let expectedSub: string | undefined;

  if (isJwt) {
    const payload = await verifyJwtAccessToken(token, config, audiences);
    // The deprecated path (no audience) keeps its old behavior, which did not
    // compare subjects
    if (audiences !== null) expectedSub = payload.sub;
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
export { fetchUserInfo, resetMissingAudienceWarning, resolveAccessToken };
