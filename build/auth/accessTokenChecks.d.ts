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
 * signed, another issuer, unknown key). jose errors carry a `code`; anything
 * without one, such as a network failure fetching the key set, is an outage
 */
declare const isTokenFault: (err: unknown) => boolean;
export { hasAcceptedAudience, hasScopeClaim, isAccessTokenType, isTokenFault, normalizeIdentifier, toAudienceList, };
