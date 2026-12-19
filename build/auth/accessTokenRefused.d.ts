/** Why `resolveAccessToken` refused a token */
declare const ACCESS_TOKEN_REFUSAL: {
    /** A JWT that is malformed, expired, badly signed or from another issuer */
    readonly invalidToken: "INVALID_TOKEN";
    /** A JWT whose `aud` names none of the API's audiences */
    readonly invalidAudience: "INVALID_TOKEN_AUDIENCE";
    /** A JWT with no `scope` claim, such as an ID token */
    readonly notAccessToken: "NOT_AN_ACCESS_TOKEN";
    /** An opaque token on an API that accepts only JWT access tokens */
    readonly opaqueRefused: "OPAQUE_TOKEN_REFUSED";
    /** An opaque token introspection reports inactive for every client of the API */
    readonly inactive: "TOKEN_INACTIVE";
    /** Userinfo answered for a different subject than the JWT names */
    readonly subjectMismatch: "SUBJECT_MISMATCH";
};
type AccessTokenRefusal = (typeof ACCESS_TOKEN_REFUSAL)[keyof typeof ACCESS_TOKEN_REFUSAL];
/**
 * An access token this API must not accept: issued for another API or client,
 * an ID token, or an opaque token the API's rule refuses. Carries `status`
 * 401, so `isAccessTokenRejected` treats it like a token the identity provider
 * refused. Never retry it against userinfo
 */
declare class AccessTokenRefusedError extends Error {
    readonly code: AccessTokenRefusal;
    readonly status = 401;
    constructor(message: string, code: AccessTokenRefusal);
}
export type { AccessTokenRefusal };
export { ACCESS_TOKEN_REFUSAL, AccessTokenRefusedError };
