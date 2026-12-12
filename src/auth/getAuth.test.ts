import { describe, expect, it, mock, spyOn } from "bun:test";

import { errors } from "jose";

import { createGetAuth } from "./getAuth";
import { OMNI_CLAIMS_NAMESPACE } from "./types";
import { UserInfoError } from "./userInfoError";

import type { AuthCache, CachedAuthData } from "./cache";
import type { BetterAuthApi, SetCookieFn } from "./getAuth";
import type { OidcClient } from "./oidc";
import type { OrganizationClaim } from "./types";

/** Build a session whose customSession fields can be overridden per test. */
const makeSession = (
  user: Record<string, unknown>,
): Awaited<ReturnType<BetterAuthApi["getSession"]>> =>
  ({
    user: { id: "ba-id", email: "user@example.com", ...user },
    session: { token: "sess", expiresAt: new Date().toISOString() },
  }) as Awaited<ReturnType<BetterAuthApi["getSession"]>>;

const makeConfig = (overrides: {
  session: Awaited<ReturnType<BetterAuthApi["getSession"]>>;
  resolveRowId?: (params: {
    identityProviderId: string;
    accessToken: string;
    user: { id: string; email: string };
  }) => Promise<string | null>;
  /** Claims returned by the mocked OIDC ID-token verification */
  idTokenClaims?: Record<string, unknown>;
  /** Claims returned by the mocked OIDC userinfo fetch */
  userInfoClaims?: Record<string, unknown>;
  /** Override the mocked Better Auth getAccessToken behavior */
  getAccessTokenImpl?: () => Promise<{
    accessToken?: string;
    idToken?: string | null;
  } | null>;
  /** Override the mocked Better Auth refreshToken behavior */
  refreshTokenImpl?: () => Promise<{
    accessToken?: string;
    idToken?: string | null;
  } | null>;
  /**
   * Raw `Set-Cookie` headers the mocked `getAccessToken` emits, standing in for
   * the rotated (chunked) account cookie Better Auth writes during rotation.
   */
  rotatedSetCookies?: string[];
  /** Override the mocked Better Auth listUserAccounts (identityProviderId recovery). */
  listUserAccountsImpl?: () => Promise<
    Array<{ providerId: string; accountId: string }>
  >;
}) => {
  const setCookieCalls: Array<{ name: string; value: string }> = [];
  const encryptCalls: CachedAuthData[] = [];

  const getAccessTokenImpl =
    overrides.getAccessTokenImpl ??
    (async () => ({
      accessToken: "access-token",
      idToken: "id-token",
    }));
  const refreshTokenImpl = overrides.refreshTokenImpl ?? (async () => null);

  // getAuth calls getAccessToken/refreshToken with returnHeaders:true, so the
  // mocks must mirror Better Auth's `{ headers, response }` shape for that
  // overload. The per-test impls still supply the token body via `response`;
  // the (empty) headers stand in for the rotated account cookie Better Auth
  // would emit
  const rotatedHeaders = new Headers();
  for (const raw of overrides.rotatedSetCookies ?? []) {
    rotatedHeaders.append("set-cookie", raw);
  }

  const listUserAccounts = mock(
    async () => (await overrides.listUserAccountsImpl?.()) ?? [],
  );

  const authApi = {
    getSession: mock(async () => overrides.session),
    getAccessToken: mock(async () => ({
      headers: rotatedHeaders,
      response: await getAccessTokenImpl(),
    })),
    refreshToken: mock(async () => ({
      headers: new Headers(),
      response: await refreshTokenImpl(),
    })),
    signOut: mock(async () => undefined),
    // only attach the method when a test opts in, so the default harness mirrors
    // a host that does not expose listUserAccounts (the method is optional)
    ...(overrides.listUserAccountsImpl ? { listUserAccounts } : {}),
  } as unknown as BetterAuthApi;

  const oidc = {
    verifyIdToken: mock(
      async () => overrides.idTokenClaims ?? { sub: "idp-sub-123" },
    ),
    fetchUserInfo: mock(
      async () => overrides.userInfoClaims ?? { sub: "idp-sub-123" },
    ),
  } as unknown as OidcClient;

  const authCache = {
    cookieName: "test-cache",
    cookieTtlSeconds: 3600,
    encrypt: mock(async (data: CachedAuthData) => {
      encryptCalls.push(data);
      return "encrypted-blob";
    }),
    decrypt: mock(async () => null),
  } as unknown as AuthCache;

  const setCookie: SetCookieFn = (name, value) => {
    setCookieCalls.push({ name, value });
  };

  return {
    authApi,
    oidc,
    authCache,
    setCookie,
    setCookieCalls,
    encryptCalls,
    listUserAccounts,
  };
};

const request = new Request("https://app.example.com");

describe("createGetAuth rowId resolution", () => {
  it("resolves rowId on a cached session whose rowId is still missing (retry path)", async () => {
    // Session was cached previously (identityProviderId present) but rowId never
    // resolved. The resolver now succeeds; getAuth must retry and populate it
    // rather than trusting the half-populated cache forever.
    const resolveRowId = mock(async () => "resolved-row-uuid");
    const cfg = makeConfig({
      session: makeSession({
        identityProviderId: "idp-sub-123",
        rowId: null,
        organizations: [],
      }),
      resolveRowId,
    });

    const getAuth = createGetAuth({ ...cfg, resolveRowId });
    const result = await getAuth(request);

    expect(resolveRowId).toHaveBeenCalledTimes(1);
    expect(result?.user.rowId).toBe("resolved-row-uuid");
  });

  it("does not set rowId when the resolver returns null, leaving it retryable", async () => {
    const resolveRowId = mock(async () => null);
    const cfg = makeConfig({
      session: makeSession({
        identityProviderId: "idp-sub-123",
        rowId: null,
        organizations: [],
      }),
      resolveRowId,
    });

    const getAuth = createGetAuth({ ...cfg, resolveRowId });
    const result = await getAuth(request);

    expect(resolveRowId).toHaveBeenCalledTimes(1);
    // unresolved rowId stays falsy (null/undefined), so the consuming app keeps
    // treating the user as needing resolution rather than locking them out
    expect(result?.user.rowId).toBeFalsy();
    // identity is still cached so OIDC verify can be skipped next time
    expect(cfg.setCookieCalls.at(-1)?.name).toBe("test-cache");
  });

  it("resolves rowId on first login (cache miss)", async () => {
    const resolveRowId = mock(async () => "fresh-row-uuid");
    const cfg = makeConfig({
      session: makeSession({}),
      resolveRowId,
    });

    const getAuth = createGetAuth({ ...cfg, resolveRowId });
    const result = await getAuth(request);

    expect(resolveRowId).toHaveBeenCalledTimes(1);
    expect(result?.user.rowId).toBe("fresh-row-uuid");
    expect(result?.user.identityProviderId).toBe("idp-sub-123");
  });

  it("skips resolution entirely when no resolver is configured", async () => {
    const cfg = makeConfig({ session: makeSession({}) });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.user.rowId).toBeUndefined();
  });
});

describe("createGetAuth session redaction", () => {
  it("never returns the session token, IP, or user agent", async () => {
    const cfg = makeConfig({ session: makeSession({}) });

    const result = await createGetAuth(cfg)(request);

    expect(result?.session).toBeDefined();
    expect(result?.session).not.toHaveProperty("token");
    expect(result?.session).not.toHaveProperty("ipAddress");
    expect(result?.session).not.toHaveProperty("userAgent");
    expect(result?.session.expiresAt).toBeDefined();
  });
});

describe("createGetAuth organization handling", () => {
  const ORGS: OrganizationClaim[] = [
    {
      id: "org-1",
      name: "Acme",
      slug: "acme",
      type: "team",
      roles: ["admin"],
      teams: [],
    },
  ];

  it("derives organizations from the verified ID token", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.organizations).toEqual(ORGS);
  });

  it("hydrates rich organizations from userinfo when the token claim is slim (ids only)", async () => {
    // Post-slim token shape: the org claim carries only ids. createGetAuth must
    // hydrate the rich details (name/slug/logo/roles/teams) from userinfo so UIs
    // keep working.
    const SLIM = [{ id: "org-1" }];
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.organizations).toEqual(ORGS);
    expect(
      (cfg.oidc as unknown as { fetchUserInfo: ReturnType<typeof mock> })
        .fetchUserInfo,
    ).toHaveBeenCalledTimes(1);
  });

  it("uses rich token organizations directly without a userinfo round-trip", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.organizations).toEqual(ORGS);
    expect(
      (cfg.oidc as unknown as { fetchUserInfo: ReturnType<typeof mock> })
        .fetchUserInfo,
    ).not.toHaveBeenCalled();
  });

  it("recovers organizations from userinfo when a refresh returns no id token", async () => {
    // The id token is only issued at login; a refresh-token grant returns just
    // an access token. Without a userinfo fallback the dashboard loses every
    // workspace after the first token refresh.
    const cfg = makeConfig({
      session: makeSession({ identityProviderId: "idp-sub-123" }),
      getAccessTokenImpl: async () => ({ accessToken: "access-token" }),
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.organizations).toEqual(ORGS);
    expect(
      (cfg.oidc as unknown as { fetchUserInfo: ReturnType<typeof mock> })
        .fetchUserInfo,
    ).toHaveBeenCalledTimes(1);
  });

  it("ignores userinfo org claims when the subject does not match (OIDC 5.3.2)", async () => {
    // A userinfo response for a different subject must never populate this
    // session's organizations, even if the access token somehow resolved it.
    const cfg = makeConfig({
      session: makeSession({ identityProviderId: "idp-sub-123" }),
      getAccessTokenImpl: async () => ({ accessToken: "access-token" }),
      userInfoClaims: { sub: "attacker-sub", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.organizations).toEqual([]);
  });

  it("never writes organizations into the cache cookie (keeps headers bounded)", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
      resolveRowId: async () => "row-uuid",
    });

    const getAuth = createGetAuth({
      ...cfg,
      resolveRowId: async () => "row-uuid",
    });
    await getAuth(request);

    expect(cfg.encryptCalls.length).toBeGreaterThan(0);
    for (const call of cfg.encryptCalls) {
      expect((call as Record<string, unknown>).organizations).toBeUndefined();
    }
  });
});

describe("createGetAuth userinfo org cache", () => {
  const ORGS: OrganizationClaim[] = [
    {
      id: "org-1",
      name: "Acme",
      slug: "acme",
      type: "team",
      roles: [],
      teams: [],
    },
  ];
  const SLIM = [{ id: "org-1" }];

  const fetchSpy = (cfg: ReturnType<typeof makeConfig>) =>
    (cfg.oidc as unknown as { fetchUserInfo: ReturnType<typeof mock> })
      .fetchUserInfo;

  it("caches userinfo hydration across requests within the TTL (one fetch)", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    const a = await getAuth(request);
    const b = await getAuth(request);

    expect(a?.organizations).toEqual(ORGS);
    expect(b?.organizations).toEqual(ORGS);
    // Second request must be served from cache, not a second userinfo round-trip
    expect(fetchSpy(cfg)).toHaveBeenCalledTimes(1);
  });

  it("refetches userinfo after the cache TTL expires", async () => {
    let clock = 1_000;
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth({
      ...cfg,
      orgCacheTtlMs: 60_000,
      now: () => clock,
    });
    await getAuth(request);
    clock += 60_001;
    await getAuth(request);

    expect(fetchSpy(cfg)).toHaveBeenCalledTimes(2);
  });

  it("bypasses the cache when forceRefreshOrgs is set (live refetch)", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    // Warm the cache, then a forced request must refetch instead of serving it.
    await getAuth(request);
    const forced = await getAuth(request, { forceRefreshOrgs: true });

    expect(forced?.organizations).toEqual(ORGS);
    expect(fetchSpy(cfg)).toHaveBeenCalledTimes(2);
  });

  it("writes the fresh result back so the next normal request is served from cache", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
      userInfoClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: ORGS },
    });

    const getAuth = createGetAuth(cfg);
    await getAuth(request, { forceRefreshOrgs: true });
    // The forced fetch repopulated the cache, so a following normal request
    // must not trigger another userinfo round-trip.
    await getAuth(request);

    expect(fetchSpy(cfg)).toHaveBeenCalledTimes(1);
  });
});

describe("createGetAuth concurrent refresh handling", () => {
  /** APIError wrapper Better Auth throws when a rotated refresh token races */
  const failedTokenError = () =>
    Object.assign(new Error("Failed to get a valid access token"), {
      body: { code: "FAILED_TO_GET_ACCESS_TOKEN" },
    });

  it("single-flights the token fetch across a concurrent request burst", async () => {
    // An SSR page fires many parallel requests for the SAME session. Each
    // triggers getAuth, but only ONE token fetch may hit Better Auth/Gatekeeper.
    // Firing N refreshes is exactly what races refresh-token rotation and logs
    // users out, so concurrent getAuth calls for one session must share a fetch.
    let resolveGate: () => void = () => {};
    const gate = new Promise<void>((r) => {
      resolveGate = r;
    });

    const cfg = makeConfig({
      session: makeSession({ identityProviderId: "idp-sub-123" }),
      getAccessTokenImpl: async () => {
        await gate;
        return { accessToken: "access-token", idToken: "id-token" };
      },
    });

    const getAuth = createGetAuth(cfg);
    const inflight = [getAuth(request), getAuth(request), getAuth(request)];
    // let all three reach the shared token fetch before it settles
    await Promise.resolve();
    resolveGate();
    const results = await Promise.all(inflight);

    expect(results.every((r) => r?.accessToken === "access-token")).toBe(true);
    const getAccessToken = (
      cfg.authApi as unknown as { getAccessToken: ReturnType<typeof mock> }
    ).getAccessToken;
    expect(getAccessToken).toHaveBeenCalledTimes(1);
  });

  it("degrades instead of signing out when a refresh loses the rotation race", async () => {
    // The BA session itself is valid (getSession succeeded); only the OAuth
    // token refresh failed because a sibling request already rotated it. This
    // must NOT destroy the session: return it token-less and let the natural
    // 401 -> re-auth path recover, rather than force-logging-out a live user.
    const cfg = makeConfig({
      session: makeSession({ identityProviderId: "idp-sub-123" }),
      getAccessTokenImpl: async () => {
        throw failedTokenError();
      },
      refreshTokenImpl: async () => {
        throw failedTokenError();
      },
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    // session preserved, just without a fresh access token
    expect(result).not.toBeNull();
    expect(result?.accessToken).toBeUndefined();
    // degraded, not ended: the browser checks once more before restoring it
    expect(result?.authStatus).toBe("degraded");
    expect(result?.user.identityProviderId).toBe("idp-sub-123");
    // never tears the session down on a single transient failure
    const signOut = (
      cfg.authApi as unknown as { signOut: ReturnType<typeof mock> }
    ).signOut;
    expect(signOut).not.toHaveBeenCalled();
    // and never clears the auth cache cookie
    expect(cfg.setCookieCalls.some((c) => c.value === "")).toBe(false);
  });
});

describe("createGetAuth rotated-cookie forwarding", () => {
  it("forwards every rotated Set-Cookie chunk verbatim to the supplied override", async () => {
    // The rotated account cookie is CHUNKED: several Set-Cookie headers per
    // rotation, including deletions for chunks no longer needed. Each must reach
    // the forwarder verbatim or the browser's cookie is corrupted and it replays
    // a stale refresh token.
    const rotatedSetCookies = [
      "omni.account_data=chunk0; Path=/; HttpOnly; SameSite=Lax",
      "omni.account_data.1=chunk1; Path=/; HttpOnly; SameSite=Lax",
      "omni.account_data.2=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    ];
    const cfg = makeConfig({
      session: makeSession({ organizations: [] }),
      rotatedSetCookies,
    });

    const forwarded: string[] = [];
    const getAuth = createGetAuth({
      ...cfg,
      forwardSetCookie: (raw) => forwarded.push(raw),
    });
    await getAuth(request);

    expect(forwarded).toEqual(rotatedSetCookies);
  });

  it("does not crash when no override is supplied and no host forwarder is available", async () => {
    // Providers has no @tanstack/react-start dep of its own, so in this test
    // environment the lazy tanstack default cannot resolve. Absent an override,
    // forwarding must degrade to a no-op rather than throwing, leaving the
    // session intact (the pre-fix behavior for non-tanstack consumers).
    const cfg = makeConfig({
      session: makeSession({ organizations: [] }),
      rotatedSetCookies: ["omni.account_data=chunk0; Path=/; HttpOnly"],
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result).not.toBeNull();
    expect(result?.accessToken).toBe("access-token");
  });
});

describe("createGetAuth identityProviderId recovery", () => {
  it("recovers identityProviderId from the OAuth account when no token supplies it (degraded session)", async () => {
    // Degraded session: the token flow yields neither a cached id nor a fresh id
    // token, so identityProviderId would be null and every id-dependent surface
    // would break. It must be recovered from the persisted `omni` OAuth account.
    const cfg = makeConfig({
      session: makeSession({ organizations: [] }),
      getAccessTokenImpl: async () => null,
      listUserAccountsImpl: async () => [
        { providerId: "credential", accountId: "ba-id" },
        { providerId: "omni", accountId: "idp-sub-recovered" },
      ],
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(cfg.listUserAccounts).toHaveBeenCalledTimes(1);
    expect(result?.user.identityProviderId).toBe("idp-sub-recovered");
    // the recovered id is cached so later requests skip the account lookup
    expect(cfg.encryptCalls.at(-1)?.identityProviderId).toBe(
      "idp-sub-recovered",
    );
  });

  it("does not call listUserAccounts when a token already supplies identityProviderId", async () => {
    const cfg = makeConfig({
      // default getAccessTokenImpl returns an id token -> identityProviderId set
      session: makeSession({ organizations: [] }),
      listUserAccountsImpl: async () => [
        { providerId: "omni", accountId: "should-not-be-used" },
      ],
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result?.user.identityProviderId).toBe("idp-sub-123");
    expect(cfg.listUserAccounts).not.toHaveBeenCalled();
  });

  it("selects the account by the configured providerId", async () => {
    const cfg = makeConfig({
      session: makeSession({ organizations: [] }),
      getAccessTokenImpl: async () => null,
      listUserAccountsImpl: async () => [
        { providerId: "omni", accountId: "omni-sub" },
        { providerId: "custom", accountId: "custom-sub" },
      ],
    });

    const getAuth = createGetAuth({ ...cfg, providerId: "custom" });
    const result = await getAuth(request);

    expect(result?.user.identityProviderId).toBe("custom-sub");
  });

  it("leaves identityProviderId null when the host does not expose listUserAccounts", async () => {
    // No listUserAccountsImpl -> the method is absent from the mocked authApi, as
    // for a host that does not expose it. Recovery must be skipped, not throw.
    const cfg = makeConfig({
      session: makeSession({ organizations: [] }),
      getAccessTokenImpl: async () => null,
    });

    const getAuth = createGetAuth(cfg);
    const result = await getAuth(request);

    expect(result).not.toBeNull();
    expect(result?.user.identityProviderId ?? null).toBeNull();
  });
});

describe("createGetAuth error logging", () => {
  const EMAIL = "person@example.com";

  it("never logs the decoded ID token claims when verification fails", async () => {
    const cfg = makeConfig({ session: makeSession({}) });
    // jose attaches the full decoded payload to a claim-validation error, so
    // logging the error object would serialize the user's email
    const jwtError = new errors.JWTClaimValidationFailed(
      'unexpected "iss" claim value',
      { sub: "idp-sub-123", email: EMAIL, name: "Person" },
      "iss",
      "check_failed",
    );
    (cfg.oidc as { verifyIdToken: unknown }).verifyIdToken = mock(async () => {
      throw jwtError;
    });
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await createGetAuth(cfg)(request);

      expect(result).not.toBeNull();
      const logged = errorSpy.mock.calls.flat();
      expect(logged.some((arg) => arg === jwtError)).toBe(false);
      expect(JSON.stringify(logged)).toContain('unexpected \\"iss\\" claim');
      expect(JSON.stringify(logged)).not.toContain(EMAIL);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("never logs error properties when the session lookup throws", async () => {
    const cfg = makeConfig({ session: makeSession({}) });
    const sessionError = Object.assign(new Error("session lookup failed"), {
      body: { user: { email: EMAIL } },
    });
    (cfg.authApi as { getSession: unknown }).getSession = mock(async () => {
      throw sessionError;
    });
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await createGetAuth(cfg)(request)).toBeNull();

      const logged = errorSpy.mock.calls.flat();
      expect(logged.some((arg) => arg === sessionError)).toBe(false);
      expect(JSON.stringify(logged)).toContain("session lookup failed");
      expect(JSON.stringify(logged)).not.toContain(EMAIL);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("createGetAuth ended sign-ins", () => {
  const SLIM = [{ id: "org-1" }];

  /** A config whose userinfo answers with the given error */
  const withUserInfoError = (error: Error) => {
    const cfg = makeConfig({
      session: makeSession({ identityProviderId: "idp-sub-123" }),
      idTokenClaims: { sub: "idp-sub-123", [OMNI_CLAIMS_NAMESPACE]: SLIM },
    });
    return {
      ...cfg,
      oidc: {
        ...cfg.oidc,
        fetchUserInfo: mock(async () => {
          throw error;
        }),
      } as unknown as OidcClient,
    };
  };

  it("is active with a token the identity provider accepts", async () => {
    const cfg = makeConfig({ session: makeSession({}) });

    const result = await createGetAuth(cfg)(request);

    expect(result?.authStatus).toBe("active");
    expect(result?.accessToken).toBe("access-token");
  });

  it("reports an unexpired token userinfo refuses as ended, never as no workspaces", async () => {
    // Gatekeeper ended the session the app's tokens belong to (signed out
    // elsewhere). The access token has not expired, so this is not a refresh
    // race: the sign-in is over
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const cfg = withUserInfoError(
        new UserInfoError("OIDC userinfo failed: 401 Unauthorized", 401),
      );

      const result = await createGetAuth(cfg)(request);

      expect(result).not.toBeNull();
      expect(result?.authStatus).toBe("ended");
      // the dead token is never handed to the app, nor the slim org ids read with it
      expect(result?.accessToken).toBeUndefined();
      expect(result?.organizations).toEqual([]);
      // nothing signs the person out here: the browser restores the sign-in
      const signOut = (
        cfg.authApi as unknown as { signOut: ReturnType<typeof mock> }
      ).signOut;
      expect(signOut).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("keeps a userinfo outage active (only a refused token ends the sign-in)", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    try {
      const cfg = withUserInfoError(
        new UserInfoError("OIDC userinfo failed: 503 Unavailable", 503),
      );

      const result = await createGetAuth(cfg)(request);

      expect(result?.authStatus).toBe("active");
      expect(result?.accessToken).toBe("access-token");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("does not resolve the app's user row with a refused token", async () => {
    const warnSpy = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const cfg = withUserInfoError(
        new UserInfoError("OIDC userinfo failed: 401 Unauthorized", 401),
      );
      const resolveRowId = mock(async () => "row-1");

      await createGetAuth({ ...cfg, resolveRowId })(request);

      expect(resolveRowId).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("fingerprints the identity provider session from the ID token's sid", async () => {
    const cfg = makeConfig({
      session: makeSession({}),
      idTokenClaims: { sub: "idp-sub-123", sid: "abc" },
    });

    const result = await createGetAuth(cfg)(request);

    expect(result?.idpSessionHash).toBe(
      "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0",
    );
    // the raw session id never reaches the result
    expect(JSON.stringify(result)).not.toContain('"abc"');
  });

  it("omits the fingerprint when the ID token carries no sid", async () => {
    const cfg = makeConfig({ session: makeSession({}) });

    const result = await createGetAuth(cfg)(request);

    expect(result).not.toHaveProperty("idpSessionHash");
  });
});
