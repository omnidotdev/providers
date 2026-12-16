import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

import { checkIdentity, useIdentitySync } from "./useIdentitySync";

import type { UseIdentitySyncOptions } from "./useIdentitySync";

const respond = (status: number, body?: unknown) => async () =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe("checkIdentity", () => {
  it("is same when the browser is signed in as the app's account", async () => {
    expect(
      await checkIdentity(
        "https://idp.example.com",
        "u1",
        respond(200, { data: { sub: "u1" } }),
      ),
    ).toBe("same");
  });

  it("is switched when another account is active", async () => {
    expect(
      await checkIdentity(
        "https://idp.example.com",
        "u1",
        respond(200, { data: { sub: "u2" } }),
      ),
    ).toBe("switched");
  });

  it("is session-changed when the same account has a different identity provider session", async () => {
    expect(
      await checkIdentity(
        "https://idp.example.com",
        "u1",
        respond(200, { data: { sub: "u1", sessionHash: "hash-new" } }),
        "hash-old",
      ),
    ).toBe("session-changed");
  });

  it("is same when the sessions match, or either side has no fingerprint", async () => {
    const idp = "https://idp.example.com";
    expect(
      await checkIdentity(
        idp,
        "u1",
        respond(200, { data: { sub: "u1", sessionHash: "hash-1" } }),
        "hash-1",
      ),
    ).toBe("same");
    expect(
      await checkIdentity(
        idp,
        "u1",
        respond(200, { data: { sub: "u1", sessionHash: "hash-1" } }),
      ),
    ).toBe("same");
    expect(
      await checkIdentity(
        idp,
        "u1",
        respond(200, { data: { sub: "u1" } }),
        "hash-1",
      ),
    ).toBe("same");
  });

  it("is signed-out on 401", async () => {
    expect(
      await checkIdentity("https://idp.example.com", "u1", respond(401)),
    ).toBe("signed-out");
  });

  it("is unknown on errors, outages, and odd answers", async () => {
    const idp = "https://idp.example.com";
    expect(await checkIdentity(idp, "u1", respond(404))).toBe("unknown");
    expect(await checkIdentity(idp, "u1", respond(500))).toBe("unknown");
    expect(await checkIdentity(idp, "u1", respond(200, {}))).toBe("unknown");
    expect(
      await checkIdentity(idp, "u1", async () => {
        throw new TypeError("network");
      }),
    ).toBe("unknown");
  });

  it("calls the endpoint with credentials and no cache", async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    await checkIdentity("https://idp.example.com/", "u1", async (url, init) => {
      seen = { url: String(url), init };
      return new Response(JSON.stringify({ data: { sub: "u1" } }));
    });
    expect(seen?.url).toBe("https://idp.example.com/api/session/current");
    expect(seen?.init?.credentials).toBe("include");
    expect(seen?.init?.cache).toBe("no-store");
  });
});

describe("useIdentitySync restoring an ended sign-in", () => {
  const MARKER_KEY = "omni.auth.session-action.marker";
  const ATTEMPT_KEY = "omni.auth.session-action.attempt";

  const render = (props: Partial<UseIdentitySyncOptions>) => {
    const onSwitched = mock(async () => {});
    const onSignedOut = mock(async () => {});
    const hook = renderHook(
      (p: Partial<UseIdentitySyncOptions>) =>
        useIdentitySync({
          // no identity provider check: these cover the server's verdict
          authBaseUrl: undefined,
          subject: "u1",
          onSwitched,
          onSignedOut,
          ...p,
        }),
      { initialProps: props },
    );
    return { ...hook, onSwitched, onSignedOut };
  };

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("signs in again once when the identity provider refused the sign-in", async () => {
    const { result, onSwitched } = render({ authStatus: "ended" });

    expect(result.current.recovery).toBe("restoring");
    await waitFor(() => expect(onSwitched).toHaveBeenCalledTimes(1));
    expect(window.localStorage.getItem(MARKER_KEY)).not.toBeNull();
  });

  it("uses onRestore when given", async () => {
    const onRestore = mock(async () => {});
    const { onSwitched } = render({ authStatus: "ended", onRestore });

    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1));
    expect(onSwitched).not.toHaveBeenCalled();
  });

  it("waits on another tab's sign-in instead of starting its own", async () => {
    window.localStorage.setItem(
      MARKER_KEY,
      JSON.stringify({ at: Date.now(), tab: "other-tab", reason: "ended" }),
    );

    const { result, onSwitched } = render({ authStatus: "ended" });

    // give the effect time to run its claim
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onSwitched).not.toHaveBeenCalled();
    expect(result.current.recovery).toBe("restoring");
  });

  it("prompts instead of looping when this tab's restore did not bring the sign-in back", async () => {
    window.sessionStorage.setItem(
      ATTEMPT_KEY,
      JSON.stringify({ at: Date.now() - 5_000, reason: "ended" }),
    );

    const { result, onSwitched } = render({ authStatus: "ended" });

    await waitFor(() => expect(result.current.recovery).toBe("failed"));
    expect(onSwitched).not.toHaveBeenCalled();
  });

  it("signs in again from the prompt even right after a failed restore", async () => {
    window.sessionStorage.setItem(
      ATTEMPT_KEY,
      JSON.stringify({ at: Date.now() - 5_000, reason: "ended" }),
    );
    const { result, onSwitched } = render({ authStatus: "ended" });
    await waitFor(() => expect(result.current.recovery).toBe("failed"));

    await act(() => result.current.signInAgain());

    expect(onSwitched).toHaveBeenCalledTimes(1);
  });

  it("checks a degraded session once more before restoring it (refresh race guard)", async () => {
    const order: string[] = [];
    const recheck = mock(async () => {
      order.push("recheck");
    });
    const { onSwitched } = render({ authStatus: "degraded", recheck });
    onSwitched.mockImplementation(async () => {
      order.push("restore");
    });

    await waitFor(() => expect(order).toEqual(["recheck", "restore"]));
  });

  it("does nothing when the recheck finds the sign-in healthy", async () => {
    const { rerender, result, onSwitched } = render({
      authStatus: "degraded",
      recheck: async () => {},
    });

    rerender({ authStatus: "active", recheck: async () => {} });

    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onSwitched).not.toHaveBeenCalled();
    expect(result.current.recovery).toBe("idle");
  });

  it("finishes this tab's restore once the sign-in is healthy again", async () => {
    const tab = "this-tab";
    window.sessionStorage.setItem("omni.auth.session-action.tab", tab);
    window.sessionStorage.setItem(
      ATTEMPT_KEY,
      JSON.stringify({ at: Date.now() - 2_000, reason: "ended" }),
    );
    window.localStorage.setItem(
      MARKER_KEY,
      JSON.stringify({ at: Date.now() - 2_000, tab, reason: "ended" }),
    );

    const { result } = render({ authStatus: "active" });

    await waitFor(() =>
      expect(window.localStorage.getItem(MARKER_KEY)).toBeNull(),
    );
    // kept for the loop guards, but no longer blocks a later restore
    expect(
      JSON.parse(window.sessionStorage.getItem(ATTEMPT_KEY) ?? "{}"),
    ).toMatchObject({ reason: "ended", resolved: true });
    expect(result.current.recovery).toBe("idle");
  });

  it("restores again later after an earlier restore came back healthy", async () => {
    window.sessionStorage.setItem(
      ATTEMPT_KEY,
      JSON.stringify({
        at: Date.now() - 5_000,
        reason: "ended",
        resolved: true,
      }),
    );

    const { onSwitched } = render({ authStatus: "ended" });

    await waitFor(() => expect(onSwitched).toHaveBeenCalledTimes(1));
  });

  it("does nothing while signed out", async () => {
    const { result, onSwitched } = render({
      subject: null,
      authStatus: "ended",
    });

    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onSwitched).not.toHaveBeenCalled();
    expect(result.current.recovery).toBe("idle");
  });
});

describe("useIdentitySync following the identity provider", () => {
  const IDP = "https://idp.example.com";
  const realFetch = globalThis.fetch;

  /** Answer `/api/session/current` with the given account and session */
  const answer = (sub: string, sessionHash?: string) => {
    const fetchMock = mock(
      async () =>
        new Response(JSON.stringify({ data: { sub, sessionHash } }), {
          status: 200,
        }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  };

  const render = (props: Partial<UseIdentitySyncOptions>) => {
    const onSwitched = mock(async () => {});
    const onSignedOut = mock(async () => {});
    const onRestore = mock(async () => {});
    const hook = renderHook(
      (p: Partial<UseIdentitySyncOptions>) =>
        useIdentitySync({
          authBaseUrl: IDP,
          subject: "u1",
          authStatus: "active",
          idpSessionHash: "hash-old",
          onSwitched,
          onSignedOut,
          onRestore,
          ...p,
        }),
      { initialProps: props },
    );
    return { ...hook, onSwitched, onSignedOut, onRestore };
  };

  const settle = () =>
    act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    // the check only runs in a visible tab; other suites may leave it hidden
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = realFetch;
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("checks the sign-in again, without restoring, when the session changed but the sign-in is still valid", async () => {
    answer("u1", "hash-new");
    const recheck = mock(async () => {});

    const { result, rerender, onSwitched, onRestore } = render({ recheck });

    await waitFor(() => expect(recheck).toHaveBeenCalledTimes(1));
    // the fresh `getAuth` says the sign-in still works
    rerender({ recheck, authStatus: "active" });
    await settle();

    expect(onRestore).not.toHaveBeenCalled();
    expect(onSwitched).not.toHaveBeenCalled();
    expect(result.current.recovery).toBe("idle");
  });

  it("does not restore a changed session when it cannot check the sign-in again", async () => {
    answer("u1", "hash-new");

    const { result, onSwitched, onRestore } = render({});
    await settle();

    expect(onRestore).not.toHaveBeenCalled();
    expect(onSwitched).not.toHaveBeenCalled();
    expect(result.current.recovery).toBe("idle");
  });

  it("restores the sign-in when the check after a session change finds it ended", async () => {
    answer("u1", "hash-new");
    const recheck = mock(async () => {});

    const { rerender, onRestore, onSwitched } = render({ recheck });

    await waitFor(() => expect(recheck).toHaveBeenCalledTimes(1));
    // the fresh `getAuth` says the identity provider refused the sign-in
    rerender({ recheck, authStatus: "ended" });

    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1));
    expect(onSwitched).not.toHaveBeenCalled();
  });

  it("follows a switch to another account", async () => {
    answer("u2", "hash-new");
    const recheck = mock(async () => {});

    const { onSwitched, onRestore } = render({ recheck });

    await waitFor(() => expect(onSwitched).toHaveBeenCalledTimes(1));
    expect(onRestore).not.toHaveBeenCalled();
  });

  it("does nothing when the session is unchanged", async () => {
    const fetchMock = answer("u1", "hash-old");
    const recheck = mock(async () => {});

    const { onSwitched, onRestore, onSignedOut } = render({ recheck });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await settle();
    expect(recheck).not.toHaveBeenCalled();
    expect(onSwitched).not.toHaveBeenCalled();
    expect(onRestore).not.toHaveBeenCalled();
    expect(onSignedOut).not.toHaveBeenCalled();
  });
});
