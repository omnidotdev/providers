// src/ai-client/errors.ts
class GatewayError extends Error {
  status;
  constructor(message, status) {
    super(message);
    this.name = "GatewayError";
    this.status = status;
  }
}
var classifyGatewayError = (status) => {
  switch (status) {
    case 401:
      return "signIn";
    case 402:
      return "outOfCredits";
    case 403:
      return "notAllowed";
    case 429:
      return "rateLimited";
    default:
      return "generic";
  }
};
// src/ai-client/gateway.ts
var NOT_CONFIGURED = "AI generation is not configured.";
var GENERIC_FAILURE = "AI generation failed. Please try again.";
var SIGN_IN_REQUIRED = "Sign in to generate, or add your own Synapse key.";
var readErrorMessage = async (response) => {
  try {
    const data = await response.json();
    if (typeof data.error === "string" && data.error.length > 0) {
      return data.error;
    }
  } catch {}
  return GENERIC_FAILURE;
};
var createGatewayClient = (config) => {
  const doFetch = config.fetchImpl ?? fetch;
  return {
    async post(path, body, opts = {}) {
      if (!config.baseUrl)
        throw new GatewayError(NOT_CONFIGURED);
      const endpoint = `${config.baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
      const headers = {
        "content-type": "application/json"
      };
      const payload = { ...body };
      if (opts.byokKey) {
        payload.byokKey = opts.byokKey;
      } else {
        const token = await config.getAccessToken?.() ?? null;
        if (!token)
          throw new GatewayError(SIGN_IN_REQUIRED, 401);
        headers.authorization = `Bearer ${token}`;
      }
      let response;
      try {
        response = await doFetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(payload)
        });
      } catch {
        throw new GatewayError(GENERIC_FAILURE);
      }
      if (!response.ok) {
        throw new GatewayError(await readErrorMessage(response), response.status);
      }
      return await response.json();
    }
  };
};
// src/ai-client/pkce.ts
var OAUTH_SCOPE = "openid profile email offline_access";
var base64UrlEncode = (bytes) => {
  let binary = "";
  for (const byte of bytes)
    binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
var randomBase64Url = (byteLength) => {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
};
var codeChallengeS256 = async (verifier) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
};
var buildAuthorizeUrl = ({
  authBaseUrl,
  clientId,
  redirectUri,
  scope,
  state,
  codeChallenge,
  prompt
}) => {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256"
  });
  if (prompt)
    params.set("prompt", prompt);
  return `${authBaseUrl.replace(/\/+$/, "")}/oauth2/authorize?${params.toString()}`;
};
var parseCallbackParams = (search) => {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const error = params.get("error");
  if (error)
    return { ok: false, error };
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state)
    return { ok: false, error: "missing_code_or_state" };
  return { ok: true, code, state };
};
var buildTokenRequestBody = ({
  clientId,
  redirectUri,
  code,
  codeVerifier
}) => new URLSearchParams({
  grant_type: "authorization_code",
  code,
  redirect_uri: redirectUri,
  client_id: clientId,
  code_verifier: codeVerifier
}).toString();
var buildRefreshRequestBody = ({
  clientId,
  refreshToken
}) => new URLSearchParams({
  grant_type: "refresh_token",
  refresh_token: refreshToken,
  client_id: clientId
}).toString();
var parseTokenResponse = (body) => {
  if (!body || typeof body !== "object")
    return null;
  const record = body;
  const accessToken = record.access_token;
  if (typeof accessToken !== "string" || accessToken.length === 0)
    return null;
  const expiresIn = record.expires_in;
  const refreshToken = record.refresh_token;
  return {
    accessToken,
    expiresIn: typeof expiresIn === "number" ? expiresIn : null,
    refreshToken: typeof refreshToken === "string" && refreshToken.length > 0 ? refreshToken : null
  };
};
// src/ai-client/session.ts
var EXPIRY_SKEW_MS = 5000;
var REFRESH_AHEAD_MS = 60000;
var DEFAULT_REFRESH_RETRY_MS = 2000;
var REFRESH_TIMEOUT_MS = 1e4;
var REFRESH_RETRY_WINDOW_MS = 20000;
var isInvalidGrant = async (response) => {
  if (response.status !== 400 && response.status !== 401)
    return false;
  try {
    const body = await response.json();
    return body.error === "invalid_grant";
  } catch {
    return false;
  }
};
var readJson = (store, key) => {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
var writeJson = (store, key, value) => {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {}
};
var removeKey = (store, key) => {
  try {
    store.removeItem(key);
  } catch {}
};
var createManagedAiAuth = (config) => {
  const tokenKey = config.tokenKey ?? "omni:ai-auth-token:v1";
  const flowKey = config.flowKey ?? "omni:ai-auth-flow:v1";
  const scope = config.scope ?? OAUTH_SCOPE;
  const prompt = config.prompt ?? "login";
  const doFetch = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => Date.now());
  const listeners = new Set;
  const notify = () => {
    for (const listener of listeners)
      listener();
  };
  const tokenEndpoint = (path) => `${config.authBaseUrl.replace(/\/+$/, "")}${path}`;
  const readStored = () => {
    const token = readJson(config.tokenStore, tokenKey);
    return token?.accessToken ? token : null;
  };
  const isLive = (token, aheadMs) => token.expiresAt === null || now() < token.expiresAt - aheadMs;
  const readToken = () => {
    const token = readStored();
    if (!token)
      return null;
    if (isLive(token, EXPIRY_SKEW_MS) || token.refreshToken)
      return token;
    removeKey(config.tokenStore, tokenKey);
    return null;
  };
  const storeTokens = (parsed) => {
    const stored = {
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresIn !== null ? now() + parsed.expiresIn * 1000 : null,
      refreshToken: parsed.refreshToken
    };
    writeJson(config.tokenStore, tokenKey, stored);
    notify();
  };
  const exchangeAndStore = async (code, codeVerifier, redirect) => {
    let parsed;
    try {
      const response = await doFetch(tokenEndpoint("/oauth2/token"), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: buildTokenRequestBody({
          clientId: config.clientId,
          redirectUri: redirect,
          code,
          codeVerifier
        })
      });
      if (!response.ok)
        return false;
      parsed = parseTokenResponse(await response.json());
    } catch {
      return false;
    }
    if (!parsed)
      return false;
    storeTokens(parsed);
    return true;
  };
  let refreshing = null;
  const attemptRefresh = async (refreshToken) => {
    try {
      const response = await doFetch(tokenEndpoint("/oauth2/token"), {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: buildRefreshRequestBody({
          clientId: config.clientId,
          refreshToken
        }),
        signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS)
      });
      if (!response.ok)
        return await isInvalidGrant(response) ? "dead" : null;
      const parsed = parseTokenResponse(await response.json());
      if (!parsed)
        return null;
      storeTokens({
        ...parsed,
        refreshToken: parsed.refreshToken ?? refreshToken
      });
      return parsed.accessToken;
    } catch {
      return null;
    }
  };
  const refresh = (refreshToken) => {
    refreshing ??= (async () => {
      try {
        const startedAt = now();
        const retryMs = config.refreshRetryMs ?? DEFAULT_REFRESH_RETRY_MS;
        let result = await attemptRefresh(refreshToken);
        if (result === null && now() - startedAt + retryMs <= REFRESH_RETRY_WINDOW_MS) {
          await new Promise((resolve) => setTimeout(resolve, retryMs));
          const current = readStored();
          if (current?.refreshToken !== refreshToken) {
            return current?.accessToken ?? null;
          }
          result = await attemptRefresh(refreshToken);
        }
        if (result === "dead") {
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
      if (!config.authBaseUrl)
        return;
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
          prompt
        });
        try {
          const query = await config.native.invokeLoopback(authorizeUrl);
          const params = parseCallbackParams(query);
          if (params.ok && params.state === state) {
            await exchangeAndStore(params.code, verifier, config.native.redirectUri);
          }
        } catch {}
        return;
      }
      const redirectUri = config.resolveRedirectUri();
      const flow = {
        verifier,
        state,
        returnTo: config.resolveReturnTo?.() ?? "/"
      };
      writeJson(config.flowStore, flowKey, flow);
      config.navigate(buildAuthorizeUrl({
        authBaseUrl: config.authBaseUrl,
        clientId: config.clientId,
        redirectUri,
        scope,
        state,
        codeChallenge,
        prompt
      }));
    },
    async completeCallback(search) {
      if (!config.authBaseUrl)
        return { ok: false, error: "not_configured" };
      const params = parseCallbackParams(search);
      if (!params.ok)
        return { ok: false, error: params.error };
      const flow = readJson(config.flowStore, flowKey);
      removeKey(config.flowStore, flowKey);
      if (!flow || flow.state !== params.state) {
        return { ok: false, error: "state_mismatch" };
      }
      const ok = await exchangeAndStore(params.code, flow.verifier, config.resolveRedirectUri());
      return ok ? { ok: true, returnTo: flow.returnTo || "/" } : { ok: false, error: "token_exchange_failed" };
    },
    async signOut() {
      const refreshToken = readStored()?.refreshToken;
      removeKey(config.tokenStore, tokenKey);
      notify();
      if (!refreshToken || !config.authBaseUrl)
        return;
      try {
        await doFetch(tokenEndpoint("/oauth2/revoke"), {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            token: refreshToken,
            token_type_hint: "refresh_token",
            client_id: config.clientId
          }).toString()
        });
      } catch {}
    },
    async getAccessToken() {
      const token = readToken();
      if (!token)
        return null;
      const aheadMs = token.refreshToken ? REFRESH_AHEAD_MS : EXPIRY_SKEW_MS;
      if (isLive(token, aheadMs))
        return token.accessToken;
      if (!token.refreshToken || !config.authBaseUrl)
        return null;
      const renewed = await refresh(token.refreshToken);
      if (renewed)
        return renewed;
      const current = readToken();
      return current && isLive(current, EXPIRY_SKEW_MS) ? current.accessToken : null;
    }
  };
};
// src/ai-client/useManagedAiAuth.ts
import { useCallback, useSyncExternalStore } from "react";
var useManagedAiAuth = (auth) => {
  const subscribe = useCallback((onChange) => auth.subscribe(onChange), [auth]);
  const isSignedIn = useSyncExternalStore(subscribe, () => auth.isSignedIn(), () => false);
  return {
    isConfigured: auth.isConfigured(),
    isSignedIn,
    signIn: auth.signIn,
    signOut: auth.signOut
  };
};
export {
  GatewayError,
  OAUTH_SCOPE,
  base64UrlEncode,
  buildAuthorizeUrl,
  buildTokenRequestBody,
  classifyGatewayError,
  codeChallengeS256,
  createGatewayClient,
  createManagedAiAuth,
  parseCallbackParams,
  parseTokenResponse,
  randomBase64Url,
  useManagedAiAuth
};
