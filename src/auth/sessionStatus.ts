/**
 * How `getAuth` judges an app's sign-in with the identity provider.
 *
 * - `active`: the app holds an access token the identity provider has not
 *   refused
 * - `degraded`: no access token could be obtained (the token refresh failed).
 *   Usually the sign-in has ended, but a refresh race looks the same for a
 *   moment, so check once more before acting on it
 * - `ended`: the identity provider refused the access token (userinfo 401).
 *   The sign-in is over: signed out, revoked, or its identity provider session
 *   is gone. A refused token that has not expired is never a refresh race
 */
type AuthStatus = "active" | "degraded" | "ended";

/**
 * Whether a sign-in needs to be restored before the app can act for the
 * person (`degraded` or `ended`)
 * @param status - `getAuth`'s verdict, if the app passes one
 */
const needsSignIn = (status: AuthStatus | null | undefined): boolean =>
  status === "degraded" || status === "ended";

/**
 * Fingerprint of an identity provider session: the unpadded base64url SHA-256
 * of its id, the `sid` claim of the app's ID token.
 *
 * Gatekeeper's `/api/session/current` answers the same fingerprint for the
 * browser's current session, so an app can tell that the session its sign-in
 * belongs to was replaced (signed out and in again as the same account)
 * without either side handing a raw session id to the browser. Both sides
 * must hash identically; the known vector `"abc"` ->
 * `ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0` is pinned by tests on each side
 * @param sessionId - The identity provider session id (`sid`)
 */
async function hashIdpSession(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(sessionId),
  );

  let binary = "";
  for (const byte of new Uint8Array(digest)) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export type { AuthStatus };
export { hashIdpSession, needsSignIn };
