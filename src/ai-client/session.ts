/**
 * Managed AI-generation sign-in for a browser client, shared across products.
 *
 * A product app has no server of its own for the AI path, so it authenticates to
 * Omni's Gatekeeper as a public, secretless OAuth client via in-browser
 * Authorization Code + PKCE (the aspen-editor pattern), stores the resulting
 * access token, and sends it as a bearer to the product API, which resolves it
 * against Gatekeeper's userinfo exactly like the rest of the fleet. Access
 * tokens are short-lived, so the refresh token issued with them (rotated on
 * every use) renews the sign-in when the access token runs out. Only the
 * managed path needs this; BYOK and local work stay anonymous and never touch it.
 *
 * Everything product-specific is injected through `ManagedAiAuthConfig`: the
 * Gatekeeper base URL and client id, where to redirect, storage keys, and an
 * optional native (desktop) flow. The core is framework-agnostic and the pure
 * request shaping lives in `pkce.ts`.
 */

import {
  OAUTH_SCOPE,
  buildAuthorizeUrl,
  buildRefreshRequestBody,
  buildTokenRequestBody,
  codeChallengeS256,
  parseCallbackParams,
  parseTokenResponse,
  randomBase64Url,
} from "./pkce";

/** A minimal synchronous key-value store (localStorage/sessionStorage shape). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Optional native (desktop) login flow, e.g. a Tauri loopback. */
export interface NativeAuthAdapter {
  /** Whether the client is running in the native shell right now. */
  isNative(): boolean;
  /** The loopback redirect URI registered for the native client. */
  redirectUri: string;
  /** Open the system browser at `authorizeUrl` and resolve the callback query string. */
  invokeLoopback(authorizeUrl: string): Promise<string>;
}

export interface ManagedAiAuthConfig {
  /** Gatekeeper base URL. When absent, auth is "not configured" and sign-in is a no-op. */
  authBaseUrl: string | undefined;
  /** The product's public OAuth client id (registered with Gatekeeper as a PKCE client). */
  clientId: string;
  /** Resolve the web redirect URI (e.g. `${origin}/auth/callback`). Called at sign-in time. */
  resolveRedirectUri: () => string;
  /** Remember where to return after a successful exchange. Called at sign-in time. */
  resolveReturnTo?: () => string;
  /** Navigate the page to the authorize URL (web flow). */
  navigate: (url: string) => void;
  /** Persistent token store (survives reloads), e.g. localStorage. */
  tokenStore: KeyValueStore;
  /** In-flight flow store (verifier/state), e.g. sessionStorage. */
  flowStore: KeyValueStore;
  /** Storage key for the token. */
  tokenKey?: string;
  /** Storage key for the in-flight flow. */
  flowKey?: string;
  /** OAuth scope; defaults to `OAUTH_SCOPE`. */
  scope?: string;
  /** OIDC prompt; defaults to "login" so the account chooser/login screen always shows. */
  prompt?: string;
  /** Optional native desktop flow. When present and active, used instead of a page redirect. */
  native?: NativeAuthAdapter;
  /** Injectable fetch, defaults to the global. */
  fetchImpl?: typeof fetch;
  /** Injectable clock (epoch ms), defaults to Date.now. */
  now?: () => number;
  /**
   * Wait (ms) before retrying a renewal that failed for a passing reason,
   * defaults to 2 seconds (inside Gatekeeper's 30 second refresh-token reuse
   * grace)
   */
  refreshRetryMs?: number;
}

interface StoredToken {
  accessToken: string;
  /** Epoch ms, or null when the endpoint reported no lifetime. */
  expiresAt: number | null;
  /** Renews the access token; replaced on every refresh. Absent on older entries */
  refreshToken?: string | null;
}

interface FlowState {
  verifier: string;
  state: string;
  /** Where to send the user back after a successful exchange. */
  returnTo: string;
}

/** The outcome of completing the OAuth redirect. */
export type CallbackResult =
  | { ok: true; returnTo: string }
  | { ok: false; error: string };

export interface ManagedAiAuth {
  /** Whether Omni sign-in is configured for this deployment (base URL present). */
  isConfigured(): boolean;
  /** Whether a valid (unexpired) access token, or a refresh token to renew one, is present. */
  isSignedIn(): boolean;
  /** Subscribe to auth-state changes; returns an unsubscribe. For useSyncExternalStore. */
  subscribe(listener: () => void): () => void;
  /** Start the PKCE login (web redirect, or the native flow when active). */
  signIn(): Promise<void>;
  /** Complete the OAuth redirect on the callback route. */
  completeCallback(search: string): Promise<CallbackResult>;
  /** Forget the stored token and revoke its refresh token. */
  signOut(): Promise<void>;
  /**
   * The current access token for a managed call, renewed with the refresh token
   * when it has run out, or null when signed out
   */
  getAccessToken(): Promise<string | null>;
}

/** Treat a token as expired this many ms early, so an in-flight request does not race expiry. */
const EXPIRY_SKEW_MS = 5_000;

/** Renew a refreshable token this many ms before it expires. */
const REFRESH_AHEAD_MS = 60_000;

/**
 * Wait before retrying a renewal that failed for a passing reason (a network
 * or server error). Well inside Gatekeeper's 30 second refresh-token reuse
 * grace, so a retry after a renewal whose answer was lost still renews
 */
const DEFAULT_REFRESH_RETRY_MS = 2_000;

/**
 * A renewal request is abandoned after this long, and no retry starts once
 * this much time has passed since the first attempt was sent: a slow attempt
 * may already have rotated the refresh token, and a retry replaying it after
 * the 30 second reuse grace would end the sign-in
 */
const REFRESH_TIMEOUT_MS = 10_000;
const REFRESH_RETRY_WINDOW_MS = 20_000;

/**
 * Whether a token endpoint refusal means the refresh token is dead (expired,
 * revoked, or the account signed out), as opposed to a passing failure
 * @param response - The token endpoint's non-ok answer
 */
const isInvalidGrant = async (response: Response): Promise<boolean> => {
  if (response.status !== 400 && response.status !== 401) return false;
  try {
    const body = (await response.json()) as { error?: unknown };
    return body.error === "invalid_grant";
  } catch {
    return false;
  }
};

/** Read + parse a JSON value from a store, tolerating private mode or bad data. */
const readJson = <T>(store: KeyValueStore, key: string): T | null => {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const writeJson = (store: KeyValueStore, key: string, value: unknown): void => {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or storage disabled; the flow still works in-memory for this
    // navigation on platforms that allow it, and simply cannot persist here
  }
};

const removeKey = (store: KeyValueStore, key: string): void => {
  try {
    store.removeItem(key);
  } catch {
    // Nothing to do if storage is unavailable
  }
};

/**
 * Create a managed-AI auth session bound to a product's Gatekeeper client and
 * storage. Shared by every product's web callback route and optional desktop flow
 */
export const createManagedAiAuth = (
  config: ManagedAiAuthConfig,
): ManagedAiAuth => {
  const tokenKey = config.tokenKey ?? "omni:ai-auth-token:v1";
  const flowKey = config.flowKey ?? "omni:ai-auth-flow:v1";
  const scope = config.scope ?? OAUTH_SCOPE;
  const prompt = config.prompt ?? "login";
  const doFetch = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => Date.now());

  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const tokenEndpoint = (path: string): string =>
    `${(config.authBaseUrl as string).replace(/\/+$/, "")}${path}`;

  /** The stored token, whether or not its access token is still live */
  const readStored = (): StoredToken | null => {
    const token = readJson<StoredToken>(config.tokenStore, tokenKey);
    return token?.accessToken ? token : null;
  };

  /** Whether the stored access token is usable for at least `aheadMs` more */
  const isLive = (token: StoredToken, aheadMs: number): boolean =>
    token.expiresAt === null || now() < token.expiresAt - aheadMs;

  /**
   * The stored token when it can still be used: a live access token, or a
   * refresh token to renew one. An expired token with nothing to renew it is
   * dropped
   */
  const readToken = (): StoredToken | null => {
    const token = readStored();
    if (!token) return null;
    if (isLive(token, EXPIRY_SKEW_MS) || token.refreshToken) return token;
    removeKey(config.tokenStore, tokenKey);
    return null;
  };

  const storeTokens = (
    parsed: NonNullable<ReturnType<typeof parseTokenResponse>>,
  ): void => {
    const stored: StoredToken = {
      accessToken: parsed.accessToken,
      expiresAt:
        parsed.expiresIn !== null ? now() + parsed.expiresIn * 1_000 : null,
      refreshToken: parsed.refreshToken,
    };
    writeJson(config.tokenStore, tokenKey, stored);
    notify();
  };

  const exchangeAndStore = async (
    code: string,
    codeVerifier: string,
    redirect: string,
  ): Promise<boolean> => {
    let parsed: ReturnType<typeof parseTokenResponse>;
    try {
      const response = await doFetch(tokenEndpoint("/oauth2/token"), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: buildTokenRequestBody({
          clientId: config.clientId,
          redirectUri: redirect,
          code,
          codeVerifier,
        }),
      });
      if (!response.ok) return false;
      parsed = parseTokenResponse(await response.json());
    } catch {
      return false;
    }
    if (!parsed) return false;

    storeTokens(parsed);
    return true;
  };

  /** The refresh in flight, shared so concurrent calls rotate the token once */
  let refreshing: Promise<string | null> | null = null;

  /**
   * One renewal attempt: the new access token, `"dead"` when the token
   * endpoint refused the refresh token (`invalid_grant`), or null for a
   * passing failure
   */
  const attemptRefresh = async (
    refreshToken: string,
  ): Promise<string | "dead" | null> => {
    try {
      const response = await doFetch(tokenEndpoint("/oauth2/token"), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: buildRefreshRequestBody({
          clientId: config.clientId,
          refreshToken,
        }),
        signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
      });

      if (!response.ok) return (await isInvalidGrant(response)) ? "dead" : null;

      const parsed = parseTokenResponse(await response.json());
      if (!parsed) return null;

      // A renewal that does not rotate the refresh token keeps the old one
      storeTokens({
        ...parsed,
        refreshToken: parsed.refreshToken ?? refreshToken,
      });
      return parsed.accessToken;
    } catch {
      return null;
    }
  };

  /**
   * Renew the access token with the refresh token. A refused refresh token
   * (`invalid_grant`: expired, revoked, or the account signed out) ends the
   * sign-in; a passing failure is retried once shortly after, then kept for
   * the next call to retry
   */
  const refresh = (refreshToken: string): Promise<string | null> => {
    refreshing ??= (async () => {
      try {
        const startedAt = now();
        const retryMs = config.refreshRetryMs ?? DEFAULT_REFRESH_RETRY_MS;
        let result = await attemptRefresh(refreshToken);
        if (
          result === null &&
          now() - startedAt + retryMs <= REFRESH_RETRY_WINDOW_MS
        ) {
          await new Promise((resolve) => setTimeout(resolve, retryMs));
          // Another tab may have renewed the sign-in meanwhile
          const current = readStored();
          if (current?.refreshToken !== refreshToken) {
            return current?.accessToken ?? null;
          }
          result = await attemptRefresh(refreshToken);
        }

        if (result === "dead") {
          // Another tab may have renewed the sign-in meanwhile; keep its tokens
          if (readStored()?.refreshToken === refreshToken) {
            removeKey(config.tokenStore, tokenKey);
            notify();
          }
          return null;
        }

        return result;
      } finally {
        refreshing = null;
      }
    })();

    return refreshing;
  };

  return {
    isConfigured: () => Boolean(config.authBaseUrl),

    isSignedIn: () => readToken() !== null,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async signIn() {
      if (!config.authBaseUrl) return;

      const verifier = randomBase64Url(32);
      const state = randomBase64Url(16);
      const codeChallenge = await codeChallengeS256(verifier);

      if (config.native?.isNative()) {
        const authorizeUrl = buildAuthorizeUrl({
          authBaseUrl: config.authBaseUrl,
          clientId: config.clientId,
          redirectUri: config.native.redirectUri,
          scope,
          state,
          codeChallenge,
          prompt,
        });
        try {
          const query = await config.native.invokeLoopback(authorizeUrl);
          const params = parseCallbackParams(query);
          if (params.ok && params.state === state) {
            await exchangeAndStore(
              params.code,
              verifier,
              config.native.redirectUri,
            );
          }
        } catch {
          // Login aborted, timed out, or the port was busy; stay signed out
        }
        return;
      }

      const redirectUri = config.resolveRedirectUri();
      const flow: FlowState = {
        verifier,
        state,
        returnTo: config.resolveReturnTo?.() ?? "/",
      };
      writeJson(config.flowStore, flowKey, flow);

      config.navigate(
        buildAuthorizeUrl({
          authBaseUrl: config.authBaseUrl,
          clientId: config.clientId,
          redirectUri,
          scope,
          state,
          codeChallenge,
          prompt,
        }),
      );
    },

    async completeCallback(search) {
      if (!config.authBaseUrl) return { ok: false, error: "not_configured" };

      const params = parseCallbackParams(search);
      if (!params.ok) return { ok: false, error: params.error };

      const flow = readJson<FlowState>(config.flowStore, flowKey);
      removeKey(config.flowStore, flowKey);
      if (!flow || flow.state !== params.state) {
        return { ok: false, error: "state_mismatch" };
      }

      const ok = await exchangeAndStore(
        params.code,
        flow.verifier,
        config.resolveRedirectUri(),
      );
      return ok
        ? { ok: true, returnTo: flow.returnTo || "/" }
        : { ok: false, error: "token_exchange_failed" };
    },

    async signOut() {
      const refreshToken = readStored()?.refreshToken;
      removeKey(config.tokenStore, tokenKey);
      notify();

      // Revoke the refresh token too, so a copy of it cannot renew the sign-in.
      // Best effort: the local sign-out already happened
      if (!refreshToken || !config.authBaseUrl) return;
      try {
        await doFetch(tokenEndpoint("/oauth2/revoke"), {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            token: refreshToken,
            token_type_hint: "refresh_token",
            client_id: config.clientId,
          }).toString(),
        });
      } catch {
        // Unreachable identity service; the token still expires on its own
      }
    },

    async getAccessToken() {
      const token = readToken();
      if (!token) return null;

      // Renew a little early, so a managed call never carries a token that
      // expires on the way
      const aheadMs = token.refreshToken ? REFRESH_AHEAD_MS : EXPIRY_SKEW_MS;
      if (isLive(token, aheadMs)) return token.accessToken;
      if (!token.refreshToken || !config.authBaseUrl) return null;

      // A renewal that failed for a passing reason still leaves an access
      // token that has not expired usable
      const renewed = await refresh(token.refreshToken);
      if (renewed) return renewed;
      const current = readToken();
      return current && isLive(current, EXPIRY_SKEW_MS)
        ? current.accessToken
        : null;
    },
  };
};
