/**
 * A userinfo request the identity provider answered with an error status.
 *
 * A 401 is the identity provider refusing the access token: the sign-in it
 * belongs to has ended (signed out, revoked, or its identity provider session
 * is gone). Gatekeeper answers a token from an ended session this way even
 * before the token's own expiry, so a 401 on an unexpired token is never a
 * refresh race
 */
class UserInfoError extends Error {
  /** HTTP status of the userinfo answer */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UserInfoError";
    this.status = status;
  }
}

/**
 * Whether an error is the identity provider refusing an access token (HTTP
 * 401 from userinfo). Reads a numeric `status`, so a host's own
 * `fetchUserInfo` that throws an error carrying one is recognized too
 * @param err - The error a userinfo call threw
 */
const isAccessTokenRejected = (err: unknown): boolean =>
  typeof err === "object" &&
  err !== null &&
  (err as { status?: unknown }).status === 401;

export { UserInfoError, isAccessTokenRejected };
