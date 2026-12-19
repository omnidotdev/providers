/** Why `resolveAccessToken` refused a token */
const ACCESS_TOKEN_REFUSAL = {
  /** A JWT that is malformed, expired, badly signed or from another issuer */
  invalidToken: "INVALID_TOKEN",
  /** A JWT whose `aud` names none of the API's audiences */
  invalidAudience: "INVALID_TOKEN_AUDIENCE",
  /** A JWT with no `scope` claim, such as an ID token */
  notAccessToken: "NOT_AN_ACCESS_TOKEN",
  /** An opaque token on an API that accepts only JWT access tokens */
  opaqueRefused: "OPAQUE_TOKEN_REFUSED",
  /** An opaque token introspection reports inactive for every client of the API */
  inactive: "TOKEN_INACTIVE",
  /** Userinfo answered for a different subject than the JWT names */
  subjectMismatch: "SUBJECT_MISMATCH",
} as const;

type AccessTokenRefusal =
  (typeof ACCESS_TOKEN_REFUSAL)[keyof typeof ACCESS_TOKEN_REFUSAL];

/**
 * An access token this API must not accept: issued for another API or client,
 * an ID token, or an opaque token the API's rule refuses. Carries `status`
 * 401, so `isAccessTokenRejected` treats it like a token the identity provider
 * refused. Never retry it against userinfo
 */
class AccessTokenRefusedError extends Error {
  readonly code: AccessTokenRefusal;
  readonly status = 401;

  constructor(message: string, code: AccessTokenRefusal) {
    super(message);
    this.name = "AccessTokenRefusedError";
    this.code = code;
  }
}

export type { AccessTokenRefusal };
export { ACCESS_TOKEN_REFUSAL, AccessTokenRefusedError };
