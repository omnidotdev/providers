import { describe, expect, test } from "bun:test";

import { createManagedAiAuth } from "./session";

import type { KeyValueStore, ManagedAiAuthConfig } from "./session";

/** In-memory KeyValueStore for tests. */
const memStore = (): KeyValueStore => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
};

/** A base config with in-memory stores and a captured navigate, overridable per test. */
const makeConfig = (
  overrides: Partial<ManagedAiAuthConfig> = {},
): { config: ManagedAiAuthConfig; navigated: string[] } => {
  const navigated: string[] = [];
  const config: ManagedAiAuthConfig = {
    authBaseUrl: "https://identity.omni.dev",
    clientId: "client-1",
    resolveRedirectUri: () => "https://app.omni.dev/auth/callback",
    resolveReturnTo: () => "https://app.omni.dev/studio",
    navigate: (url) => navigated.push(url),
    tokenStore: memStore(),
    flowStore: memStore(),
    now: () => 1_000_000,
    ...overrides,
  };
  return { config, navigated };
};

describe("createManagedAiAuth", () => {
  test("reports not-configured and no-ops sign-in without a base URL", async () => {
    const { config, navigated } = makeConfig({ authBaseUrl: undefined });
    const auth = createManagedAiAuth(config);
    expect(auth.isConfigured()).toBe(false);
    await auth.signIn();
    expect(navigated).toHaveLength(0);
  });

  test("sign-in stores the flow and navigates to a valid authorize URL", async () => {
    const { config, navigated } = makeConfig();
    const auth = createManagedAiAuth(config);

    await auth.signIn();

    expect(navigated).toHaveLength(1);
    const url = new URL(navigated[0]!);
    expect(url.pathname).toBe("/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("prompt")).toBe("login");

    // The in-flight flow (verifier + state) is persisted with the matching state
    const flowRaw = config.flowStore.getItem("omni:ai-auth-flow:v1");
    expect(flowRaw).toBeTruthy();
    const flow = JSON.parse(flowRaw as string);
    expect(flow.state).toBe(url.searchParams.get("state"));
    expect(typeof flow.verifier).toBe("string");
    expect(flow.returnTo).toBe("https://app.omni.dev/studio");
  });

  test("completeCallback rejects a state mismatch and never exchanges", async () => {
    let fetched = false;
    const { config } = makeConfig({
      fetchImpl: (async () => {
        fetched = true;
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch,
    });
    const auth = createManagedAiAuth(config);
    await auth.signIn(); // stores a flow with some state

    const result = await auth.completeCallback("?code=abc&state=not-the-state");
    expect(result).toEqual({ ok: false, error: "state_mismatch" });
    expect(fetched).toBe(false);
  });

  test("completeCallback exchanges the code and stores a usable token", async () => {
    let capturedState = "";
    const { config } = makeConfig({
      navigate: () => {},
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ access_token: "tok-123", expires_in: 3600 }),
          { status: 200 },
        )) as unknown as typeof fetch,
    });
    const auth = createManagedAiAuth(config);
    await auth.signIn();
    capturedState = JSON.parse(
      config.flowStore.getItem("omni:ai-auth-flow:v1") as string,
    ).state;

    const result = await auth.completeCallback(
      `?code=the-code&state=${capturedState}`,
    );
    expect(result).toEqual({
      ok: true,
      returnTo: "https://app.omni.dev/studio",
    });
    expect(auth.isSignedIn()).toBe(true);
    expect(await auth.getAccessToken()).toBe("tok-123");
  });

  test("a token past its lifetime (with skew) reads as signed-out", async () => {
    // now() is fixed at 1_000_000; a 1s token minus 5s skew is already expired
    const { config } = makeConfig({
      navigate: () => {},
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ access_token: "tok-xyz", expires_in: 1 }),
          { status: 200 },
        )) as unknown as typeof fetch,
    });
    const auth = createManagedAiAuth(config);
    await auth.signIn();
    const state = JSON.parse(
      config.flowStore.getItem("omni:ai-auth-flow:v1") as string,
    ).state;
    await auth.completeCallback(`?code=c&state=${state}`);

    expect(auth.isSignedIn()).toBe(false);
    expect(await auth.getAccessToken()).toBeNull();
  });

  test("signOut clears the token and notifies subscribers", async () => {
    const { config } = makeConfig({
      navigate: () => {},
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200 },
        )) as unknown as typeof fetch,
    });
    const auth = createManagedAiAuth(config);

    let notifications = 0;
    auth.subscribe(() => {
      notifications += 1;
    });

    await auth.signIn();
    const state = JSON.parse(
      config.flowStore.getItem("omni:ai-auth-flow:v1") as string,
    ).state;
    await auth.completeCallback(`?code=c&state=${state}`); // notify #1
    expect(auth.isSignedIn()).toBe(true);

    await auth.signOut(); // notify #2
    expect(auth.isSignedIn()).toBe(false);
    expect(notifications).toBe(2);
  });

  describe("renewing with the refresh token", () => {
    type Call = { url: string; body: URLSearchParams };

    /** A sign-in whose token endpoint answers with `responses`, in order */
    const signedIn = async (responses: (Response | Error)[]) => {
      const calls: Call[] = [];
      let clock = 1_000_000;
      const { config } = makeConfig({
        navigate: () => {},
        now: () => clock,
        refreshRetryMs: 0,
        fetchImpl: (async (url: string, init: RequestInit) => {
          calls.push({
            url,
            body: new URLSearchParams(init.body as string),
          });
          const next = responses.shift();
          if (next instanceof Error) throw next;
          return next ?? new Response("{}", { status: 200 });
        }) as unknown as typeof fetch,
      });
      const auth = createManagedAiAuth(config);
      await auth.signIn();
      const state = JSON.parse(
        config.flowStore.getItem("omni:ai-auth-flow:v1") as string,
      ).state;
      await auth.completeCallback(`?code=c&state=${state}`);
      return {
        auth,
        calls,
        config,
        advance: (ms: number) => {
          clock += ms;
        },
      };
    };

    const tokens = (accessToken: string, refreshToken?: string) =>
      new Response(
        JSON.stringify({
          access_token: accessToken,
          expires_in: 900,
          ...(refreshToken ? { refresh_token: refreshToken } : {}),
        }),
        { status: 200 },
      );

    test("asks for offline access so a refresh token is issued", async () => {
      const { config, navigated } = makeConfig();
      await createManagedAiAuth(config).signIn();
      expect(
        new URL(navigated[0]!).searchParams.get("scope")?.split(" "),
      ).toContain("offline_access");
    });

    test("an expired access token is renewed and the rotated refresh token kept", async () => {
      const { auth, calls, config, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        tokens("tok-2", "rt-2"),
      ]);

      expect(await auth.getAccessToken()).toBe("tok-1");
      expect(calls).toHaveLength(1);

      advance(15 * 60 * 1000);
      expect(auth.isSignedIn()).toBe(true);
      expect(await auth.getAccessToken()).toBe("tok-2");

      const refreshCall = calls[1]!;
      expect(refreshCall.url).toBe("https://identity.omni.dev/oauth2/token");
      expect(refreshCall.body.get("grant_type")).toBe("refresh_token");
      expect(refreshCall.body.get("refresh_token")).toBe("rt-1");
      expect(
        JSON.parse(config.tokenStore.getItem("omni:ai-auth-token:v1") as string)
          .refreshToken,
      ).toBe("rt-2");
    });

    test("renews a minute ahead of expiry, sharing one refresh between calls", async () => {
      const { auth, calls, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        tokens("tok-2", "rt-2"),
      ]);

      advance(14 * 60 * 1000 + 30 * 1000);
      const [a, b] = await Promise.all([
        auth.getAccessToken(),
        auth.getAccessToken(),
      ]);
      expect([a, b]).toEqual(["tok-2", "tok-2"]);
      expect(calls).toHaveLength(2);
    });

    test("a refused refresh ends the sign-in", async () => {
      const { auth, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Response(JSON.stringify({ error: "invalid_grant" }), {
          status: 400,
        }),
      ]);

      advance(15 * 60 * 1000);
      expect(await auth.getAccessToken()).toBeNull();
      expect(auth.isSignedIn()).toBe(false);
    });

    test("a passing failure is retried once right away", async () => {
      const { auth, calls, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Error("offline"),
        tokens("tok-2", "rt-2"),
      ]);

      advance(15 * 60 * 1000);
      expect(await auth.getAccessToken()).toBe("tok-2");
      expect(calls).toHaveLength(3);
      expect(calls[2]!.body.get("refresh_token")).toBe("rt-1");
    });

    test("a network or server error keeps the sign-in for the next try", async () => {
      const { auth, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Error("offline"),
        new Response("", { status: 503 }),
        tokens("tok-2", "rt-2"),
      ]);

      advance(15 * 60 * 1000);
      expect(await auth.getAccessToken()).toBeNull();
      expect(auth.isSignedIn()).toBe(true);
      expect(await auth.getAccessToken()).toBe("tok-2");
    });

    test("only invalid_grant ends the sign-in, not a rate limit or another refusal", async () => {
      const { auth, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Response("", { status: 429 }),
        new Response(JSON.stringify({ error: "invalid_request" }), {
          status: 400,
        }),
      ]);

      advance(15 * 60 * 1000);
      expect(await auth.getAccessToken()).toBeNull();
      expect(auth.isSignedIn()).toBe(true);
    });

    test("no retry once a slow first attempt ran past the retry window", async () => {
      const { auth, calls, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Error("timed out"),
        tokens("tok-2", "rt-2"),
      ]);

      advance(15 * 60 * 1000);
      const pending = auth.getAccessToken();
      // the first attempt takes 25 seconds before it fails
      advance(25_000);
      expect(await pending).toBeNull();
      expect(calls).toHaveLength(2);
    });

    test("an early renewal that fails keeps using the unexpired access token", async () => {
      const { auth, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        new Error("offline"),
        new Error("offline"),
      ]);

      advance(14 * 60 * 1000 + 30 * 1000);
      expect(await auth.getAccessToken()).toBe("tok-1");
    });

    test("a renewal that does not rotate the refresh token keeps the old one", async () => {
      const { auth, config, advance } = await signedIn([
        tokens("tok-1", "rt-1"),
        tokens("tok-2"),
      ]);

      advance(15 * 60 * 1000);
      expect(await auth.getAccessToken()).toBe("tok-2");
      expect(
        JSON.parse(config.tokenStore.getItem("omni:ai-auth-token:v1") as string)
          .refreshToken,
      ).toBe("rt-1");
    });

    test("signing out revokes the refresh token", async () => {
      const { auth, calls } = await signedIn([tokens("tok-1", "rt-1")]);

      await auth.signOut();

      expect(auth.isSignedIn()).toBe(false);
      const revoke = calls.at(-1)!;
      expect(revoke.url).toBe("https://identity.omni.dev/oauth2/revoke");
      expect(revoke.body.get("token")).toBe("rt-1");
      expect(revoke.body.get("token_type_hint")).toBe("refresh_token");
      expect(revoke.body.get("client_id")).toBe("client-1");
    });
  });
});
