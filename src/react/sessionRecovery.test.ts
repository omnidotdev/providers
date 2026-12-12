import { describe, expect, it, mock } from "bun:test";

import {
  MARKER_TTL_MS,
  claimSessionAction,
  completeSessionAction,
  failSessionAction,
  lastSessionAttempt,
  recordSessionAttempt,
  sessionActionDoneSince,
  sessionActionWaitMs,
  startSignInOnce,
  subscribeSessionActions,
} from "./sessionRecovery";

import type { SessionActionEnv, SessionActionMessage } from "./sessionRecovery";

/** In-memory Storage */
const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

/**
 * Browser tabs of one app: one shared localStorage, Web Lock, and
 * BroadcastChannel bus, and a sessionStorage per tab
 */
const makeBrowser = () => {
  let clock = 1_000_000;
  const local = memoryStorage();
  const listeners = new Set<(data: unknown) => void>();
  let lockChain = Promise.resolve();

  const tab = (): SessionActionEnv => ({
    local,
    session: memoryStorage(),
    locks: {
      request: <T>(_name: string, callback: () => T | Promise<T>) => {
        const run = lockChain.then(callback);
        lockChain = run.then(
          () => undefined,
          () => undefined,
        );
        return run as Promise<T>;
      },
    },
    openChannel: () => {
      const channel = {
        onmessage: null as ((event: { data: unknown }) => void) | null,
        postMessage: (message: unknown) => {
          for (const listener of listeners) {
            if (listener !== deliver) listener(message);
          }
        },
        close: () => listeners.delete(deliver),
      };
      const deliver = (data: unknown) => channel.onmessage?.({ data });
      listeners.add(deliver);
      return channel;
    },
    onStorage: null,
    now: () => clock,
  });

  return {
    tab,
    advance: (ms: number) => {
      clock += ms;
    },
  };
};

describe("claimSessionAction", () => {
  it("elects exactly one leader among tabs acting at the same moment", async () => {
    const browser = makeBrowser();
    const tabs = [browser.tab(), browser.tab(), browser.tab()];

    const claims = await Promise.all(
      tabs.map((env) => claimSessionAction("ended", env)),
    );

    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("lets the leader claim again after its own sign-in round trip", async () => {
    const browser = makeBrowser();
    const leader = browser.tab();

    expect(await claimSessionAction("ended", leader)).toBe(true);
    browser.advance(5_000);
    expect(await claimSessionAction("ended", leader)).toBe(true);
  });

  it("frees the tabs once a stuck leader's claim runs out", async () => {
    const browser = makeBrowser();
    const [leader, other] = [browser.tab(), browser.tab()];

    await claimSessionAction("ended", leader);
    expect(await claimSessionAction("ended", other)).toBe(false);
    expect(sessionActionWaitMs(other)).toBe(MARKER_TTL_MS);

    browser.advance(MARKER_TTL_MS);
    expect(sessionActionWaitMs(other)).toBe(0);
    expect(await claimSessionAction("ended", other)).toBe(true);
  });

  it("still elects a leader where Web Locks are missing", async () => {
    const browser = makeBrowser();
    const [a, b] = [
      { ...browser.tab(), locks: null },
      { ...browser.tab(), locks: null },
    ];

    expect(await claimSessionAction("ended", a)).toBe(true);
    expect(await claimSessionAction("ended", b)).toBe(false);
  });
});

describe("completeSessionAction", () => {
  it("releases the waiting tabs with the leader's reason", async () => {
    const browser = makeBrowser();
    const [leader, waiting] = [browser.tab(), browser.tab()];
    const heard: SessionActionMessage[] = [];
    const stop = subscribeSessionActions((m) => heard.push(m), waiting);

    await claimSessionAction("session-changed", leader);
    browser.advance(1);
    expect(completeSessionAction("ended", leader)).toBe(true);
    stop();

    expect(heard).toEqual([
      { type: "started", reason: "session-changed" },
      { type: "done", reason: "session-changed" },
    ]);
    expect(sessionActionWaitMs(waiting)).toBe(0);
    expect(sessionActionDoneSince(1_000_000, waiting)).toBe(true);
  });

  it("never releases another tab's claim (a page that looks signed in cannot cut a sign-in short)", async () => {
    const browser = makeBrowser();
    const [leader, other] = [browser.tab(), browser.tab()];

    await claimSessionAction("ended", leader);

    expect(completeSessionAction("ended", other)).toBe(false);
    expect(sessionActionWaitMs(other)).toBeGreaterThan(0);
  });
});

describe("failSessionAction", () => {
  it("tells the waiting tabs to prompt instead of waiting out the claim", async () => {
    const browser = makeBrowser();
    const [leader, waiting] = [browser.tab(), browser.tab()];
    const heard: SessionActionMessage[] = [];

    await claimSessionAction("ended", leader);
    const stop = subscribeSessionActions((m) => heard.push(m), waiting);
    failSessionAction(leader);
    stop();

    expect(heard).toEqual([{ type: "failed" }]);
    expect(sessionActionWaitMs(waiting)).toBe(0);
  });
});

describe("session attempts", () => {
  it("are kept per tab", () => {
    const browser = makeBrowser();
    const [a, b] = [browser.tab(), browser.tab()];

    recordSessionAttempt({ reason: "session-changed", key: "hash-2" }, a);

    expect(lastSessionAttempt(a)).toMatchObject({
      reason: "session-changed",
      key: "hash-2",
    });
    expect(lastSessionAttempt(b)).toBeNull();
  });
});

describe("startSignInOnce", () => {
  it("starts one sign-in across tabs; the others wait for it", async () => {
    const browser = makeBrowser();
    const [first, second] = [browser.tab(), browser.tab()];
    const start = mock(async () => {});
    const onWaitExpired = mock(() => {});

    expect(await startSignInOnce(start, {}, first)).toBe("leading");
    expect(await startSignInOnce(start, { onWaitExpired }, second)).toBe(
      "following",
    );
    expect(start).toHaveBeenCalledTimes(1);

    // The sign-in failed in the first tab: the second offers a button
    failSessionAction(first);
    expect(onWaitExpired).toHaveBeenCalledTimes(1);
  });

  it("releases the other tabs when starting the sign-in throws", async () => {
    const browser = makeBrowser();
    const [first, second] = [browser.tab(), browser.tab()];

    await expect(
      startSignInOnce(
        async () => {
          throw new Error("offline");
        },
        {},
        first,
      ),
    ).rejects.toThrow("offline");

    expect(sessionActionWaitMs(second)).toBe(0);
  });
});
