import type { JWTPayload } from "jose";
/**
 * The JWT access token checks every Omni resource server shares, used by both
 * `resolveAccessToken` and `createAccessTokenVerifier` so they cannot drift
 */
/** Compare URLs and identifiers without a trailing slash */
declare const normalizeIdentifier: (value: string) => string;
/** Accepted audiences, normalized, with empty values dropped */
declare const toAudienceList: (audience: string | readonly string[]) => string[];
/** Whether a verified payload's `aud` names one of the accepted audiences */
declare const hasAcceptedAudience: (payload: JWTPayload, audiences: readonly string[]) => boolean;
/**
 * Whether a JWT header `typ` allows an access token. RFC 9068 access tokens
 * may carry `at+jwt` (RFC 7515 allows an `application/` prefix); any other
 * explicit type is not an access token
 */
declare const isAccessTokenType: (typ: string | undefined) => boolean;
/**
 * Whether a verified payload is an access token: an ID token never carries
 * `scope`, an access token always does
 */
declare const hasScopeClaim: (payload: JWTPayload) => boolean;
/**
 * Whether a `jwtVerify` error is the token's fault (malformed, expired, badly
 * signed, another issuer, unknown key). Only jose's own codes count, which all
 * start with `ERR_J`; that prefix is what keeps a network failure fetching the
 * key set an outage, since Bun's network errors also carry a `code`
 * (`ECONNREFUSED`, `ENOTFOUND`, ...)
 */
declare const isTokenFault: (err: unknown) => boolean;
export { hasAcceptedAudience, hasScopeClaim, isAccessTokenType, isTokenFault, normalizeIdentifier, toAudienceList, };
