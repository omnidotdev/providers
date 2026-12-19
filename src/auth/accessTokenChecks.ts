import type { JWTPayload } from "jose";

/**
 * The JWT access token checks every Omni resource server shares, used by both
 * `resolveAccessToken` and `createAccessTokenVerifier` so they cannot drift
 */

/** Compare URLs and identifiers without a trailing slash */
const normalizeIdentifier = (value: string): string =>
  value.replace(/\/+$/, "");

/** Accepted audiences, normalized, with empty values dropped */
const toAudienceList = (audience: string | readonly string[]): string[] =>
  (typeof audience === "string" ? [audience] : [...audience])
    .map(normalizeIdentifier)
    .filter((value) => value.length > 0);

/** Whether a verified payload's `aud` names one of the accepted audiences */
const hasAcceptedAudience = (
  payload: JWTPayload,
  audiences: readonly string[],
): boolean =>
  (Array.isArray(payload.aud) ? payload.aud : [payload.aud])
    .filter((value): value is string => typeof value === "string")
    .map(normalizeIdentifier)
    .some((value) => audiences.includes(value));

/**
 * Whether a JWT header `typ` allows an access token. RFC 9068 access tokens
 * may carry `at+jwt` (RFC 7515 allows an `application/` prefix); any other
 * explicit type is not an access token
 */
const isAccessTokenType = (typ: string | undefined): boolean =>
  typ === undefined || /^(application\/)?(at\+)?jwt$/i.test(typ);

/**
 * Whether a verified payload is an access token: an ID token never carries
 * `scope`, an access token always does
 */
const hasScopeClaim = (payload: JWTPayload): boolean =>
  typeof payload.scope === "string";

/**
 * jose error codes that mean the key set could not be read (an identity
 * provider outage), not that the token is bad.
 *
 * A token whose key is missing from the set (ERR_JWKS_NO_MATCHING_KEY) is
 * deliberately a refusal: a key rotated inside jose's 30 second refetch
 * cooldown then reads as a 401 for that window rather than as an outage, which
 * would let an unknown-key token keep a cached session alive
 */
const KEY_SET_UNAVAILABLE_CODES = new Set([
  "ERR_JWKS_TIMEOUT",
  "ERR_JWKS_INVALID",
  // A non-200 key set response
  "ERR_JOSE_GENERIC",
]);

/**
 * Whether a `jwtVerify` error is the token's fault (malformed, expired, badly
 * signed, another issuer, unknown key). Only jose's own codes count, which all
 * start with `ERR_J`; that prefix is what keeps a network failure fetching the
 * key set an outage, since Bun's network errors also carry a `code`
 * (`ECONNREFUSED`, `ENOTFOUND`, ...)
 */
const isTokenFault = (err: unknown): boolean => {
  const code = (err as { code?: unknown } | null)?.code;

  return (
    typeof code === "string" &&
    code.startsWith("ERR_J") &&
    !KEY_SET_UNAVAILABLE_CODES.has(code)
  );
};

export {
  hasAcceptedAudience,
  hasScopeClaim,
  isAccessTokenType,
  isTokenFault,
  normalizeIdentifier,
  toAudienceList,
};
