/** Minimal token result shape returned by Better Auth's getAccessToken/refreshToken */
type TokenResult = {
  accessToken?: string;
  accessTokenExpiresAt?: Date | string;
  idToken?: string | null;
};

type EnsureFreshTokenConfig = {
  /** Retrieve the current access token (typically auth.api.getAccessToken) */
  getAccessToken: () => Promise<TokenResult | null>;
  /** Force-refresh using the stored refresh token (typically auth.api.refreshToken) */
  refreshToken: () => Promise<TokenResult | null>;
  /**
   * Waits before retrying a `getAccessToken` that failed for an unknown reason
   * (see `isOpaqueTokenFailure`). Defaults to `TOKEN_RETRY_DELAYS_MS`; pass
   * `[]` to disable retries
   */
  retryDelaysMs?: readonly number[];
};

/**
 * Waits before each retry of a `getAccessToken` that failed for an unknown
 * reason. Better Auth hides why a refresh failed, so a network blip or an
 * identity provider restart looks exactly like a dead refresh token, and
 * callers that clear the session on `isInvalidGrant` would sign the person
 * out. A retry rides out the blip. It stays well inside the identity
 * provider's 30 second refresh-token reuse grace, so a retry after a refresh
 * whose response was lost is still honored
 */
const TOKEN_RETRY_DELAYS_MS: readonly number[] = [300, 1200];

/**
 * No retry starts this long after the first attempt did. A slow attempt may
 * already have rotated the refresh token at the identity provider, and a retry
 * replaying it after the 30 second reuse grace would end the sign-in
 */
const TOKEN_RETRY_WINDOW_MS = 20_000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Whether an error is Better Auth's generic token failure, which hides the
 * real cause (a refused refresh token or a passing network or provider error)
 */
function isOpaqueTokenFailure(err: unknown): boolean {
  if (err == null || typeof err !== "object" || !("body" in err)) return false;

  const body = (err as { body: unknown }).body;

  return (
    typeof body === "object" &&
    body !== null &&
    (body as { code?: string }).code === "FAILED_TO_GET_ACCESS_TOKEN"
  );
}

/**
 * Call `getAccessToken`, retrying an opaque failure (see
 * `isOpaqueTokenFailure`) after each delay. Any other error, or the last
 * opaque one, is thrown
 */
async function getAccessTokenWithRetry(
  getAccessToken: () => Promise<TokenResult | null>,
  delaysMs: readonly number[],
): Promise<TokenResult | null> {
  const startedAt = Date.now();

  for (let attempt = 0; ; attempt++) {
    try {
      return await getAccessToken();
    } catch (err) {
      const delay = delaysMs[attempt];
      if (
        delay === undefined ||
        !isOpaqueTokenFailure(err) ||
        Date.now() - startedAt + delay > TOKEN_RETRY_WINDOW_MS
      ) {
        throw err;
      }
      await sleep(delay);
    }
  }
}

/**
 * Check whether a JWT's `exp` claim is expired or within the buffer window.
 * Decodes the payload without signature verification (this is only an expiry
 * gate for refresh decisions, not an auth boundary).
 * @param token - Raw JWT string
 * @param bufferMs - Buffer in ms before expiry to consider "expired"
 * @returns `true` if the token is expired or within the buffer window
 */
function isIdTokenExpired(token: string, bufferMs: number): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const expMs = (payload.exp as number) * 1000;

    return expMs - Date.now() < bufferMs;
  } catch {
    // Malformed token — don't trigger a refresh on parse failure
    return false;
  }
}

/**
 * Get a valid access token, refreshing when needed.
 *
 * Better Auth's `getAccessToken` already performs an internal refresh when
 * `accessTokenExpiresAt` is set and the token is near expiry (within 5 s).
 * That internal refresh hits the OIDC provider, which rotates the refresh
 * token (revokes old, issues new).
 *
 * IMPORTANT: We must NOT call `refreshToken` separately after `getAccessToken`
 * has already returned a valid access token. With refresh token rotation, a
 * second refresh attempt would use the OLD refresh token from the request
 * cookies (the cookie update from the first refresh is in the response, not
 * yet visible to subsequent internal API calls). The OIDC provider sees the
 * revoked token and deletes ALL tokens for that client/user, permanently
 * poisoning the session.
 *
 * We only call `refreshToken` when `getAccessToken` returned NO access token
 * at all (e.g. the account cookie is missing or corrupt).
 *
 * A `getAccessToken` that fails with Better Auth's generic
 * `FAILED_TO_GET_ACCESS_TOKEN` is retried briefly first (see
 * `TOKEN_RETRY_DELAYS_MS`), so a passing failure is not mistaken for a dead
 * refresh token. The error is rethrown only once the retries are spent.
 */
async function ensureFreshAccessToken(
  config: EnsureFreshTokenConfig,
): Promise<TokenResult | null> {
  const result = await getAccessTokenWithRetry(
    config.getAccessToken,
    config.retryDelaysMs ?? TOKEN_RETRY_DELAYS_MS,
  );

  // If getAccessToken returned a valid token, trust it. BA's internal logic
  // already refreshed if needed. Do not trigger a separate refresh call.
  if (result?.accessToken) {
    return result;
  }

  // No token at all, try refreshing before giving up
  try {
    const refreshed = await config.refreshToken();
    if (refreshed?.accessToken) return refreshed;
  } catch (err) {
    // Permanently invalid grants must propagate so callers can force re-auth
    if (isInvalidGrant(err)) throw err;
  }

  return result;
}

/**
 * Check if an error represents a permanently invalid refresh token.
 * When true, the session should be cleared to force re-authentication.
 *
 * Detects three error shapes:
 * 1. Direct Error with "invalid_grant" in the message
 * 2. Error with a `cause.error === "invalid_grant"` (nested)
 * 3. Better Auth APIError wrapper — BA catches the real error and
 *    re-throws a generic `FAILED_TO_GET_ACCESS_TOKEN` code, hiding
 *    the inner `invalid_grant`. We treat this wrapper as stale tokens
 *    since a persistent token-fetch failure means re-auth is needed.
 */
function isInvalidGrant(err: unknown): boolean {
  if (err == null || typeof err !== "object") return false;

  // Shape 1: Error with message containing the grant error
  if (
    err instanceof Error &&
    (err.message.includes("invalid_grant") ||
      err.message.includes("invalid refresh token"))
  ) {
    return true;
  }

  // Shape 2: Error with nested cause
  if (
    err instanceof Error &&
    "cause" in err &&
    typeof err.cause === "object" &&
    err.cause !== null &&
    "error" in err.cause &&
    (err.cause as { error: string }).error === "invalid_grant"
  ) {
    return true;
  }

  // Shape 3: Better Auth APIError wrapper (body.code). `ensureFreshAccessToken`
  // retries it first, so by the time a caller sees it the failure persisted
  if (isOpaqueTokenFailure(err)) return true;

  return false;
}

export type { EnsureFreshTokenConfig, TokenResult };
export { ensureFreshAccessToken, isIdTokenExpired, isInvalidGrant };
