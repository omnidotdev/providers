import type { JWTPayload } from "jose";

/**
 * The JWT access token checks every Omni resource server shares, used by both
 * `resolveAccessToken` and `createAccessTokenVerifier` so they cannot drift
 */

/** Compare URLs and identifiers without a trailing slash */
const normalizeIdentifier = (value: string): string =>
  value.replace(/\/+$/, "");

/**
 * Accepted audiences, normalized, with empty values dropped. A string is a
 * comma-separated list (e.g. an `AUTH_AUDIENCE` env value), as is each entry
 * of an array
 */
const toAudienceList = (audience: string | readonly string[]): string[] =>
  (typeof audience === "string" ? [audience] : [...audience])
    .flatMap((value) => value.split(","))
    .map((value) => normalizeIdentifier(value.trim()))
    .filter((value) => value.length > 0);

/** Gatekeeper signs every token with Ed25519, so other algorithms are refused */
const DEFAULT_ACCESS_TOKEN_ALGORITHMS: readonly string[] = ["EdDSA"];

/**
 * The JWS algorithms a JWT access token may be signed with
 * @param algorithms - Configured algorithms (defaults to Gatekeeper's `EdDSA`)
 * @throws {Error} When the list names no algorithm
 */
const toAlgorithmList = (algorithms?: readonly string[]): string[] => {
  if (algorithms === undefined) return [...DEFAULT_ACCESS_TOKEN_ALGORITHMS];

  const list = algorithms
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  if (list.length === 0) {
    throw new Error("Access token algorithms must name at least one algorithm");
  }

  return list;
};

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

/** Whether a `jwtVerify` error means no key in the set matches the token's */
const isUnknownSigningKey = (err: unknown): boolean =>
  (err as { code?: unknown } | null)?.code === "ERR_JWKS_NO_MATCHING_KEY";

export {
  hasAcceptedAudience,
  hasScopeClaim,
  isAccessTokenType,
  isTokenFault,
  isUnknownSigningKey,
  normalizeIdentifier,
  toAlgorithmList,
  toAudienceList,
};
