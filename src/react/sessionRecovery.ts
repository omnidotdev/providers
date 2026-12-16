/**
 * Cross-tab coordination for the sign-in and sign-out actions an app runs on
 * its own (following the identity provider, or restoring a sign-in that
 * ended).
 *
 * Every open tab of an app notices the same change at about the same time.
 * Left alone, each one starts its own sign-in redirect, and the redirects
 * overwrite each other's sign-in state (one shared cookie per app), so all
 * but the last fail with `state_mismatch`. Here exactly one tab, the leader,
 * runs the action; the others wait and reload once it completes. A marker in
 * localStorage, written under a Web Lock where the browser has them, elects
 * the leader; a BroadcastChannel (with the marker's `storage` event as a
 * fallback) tells the waiting tabs how it went
 */

/** Why an app runs a sign-in or sign-out action on its own */
type SessionActionReason =
  /** The browser signed out of the identity provider */
  | "signed-out"
  /** The browser is signed in to the identity provider as another account */
  | "switched"
  /**
   * Same account, but a different identity provider session. No longer run
   * (a changed session only loads the sign-in again); kept so markers written
   * by earlier versions still read
   */
  | "session-changed"
  /** The identity provider refused the app's tokens (or none could be refreshed) */
  | "ended"
  /** A plain sign-in redirect (a sign-in page) */
  | "sign-in";

/** A leader's announcement to the other tabs */
type SessionActionMessage =
  | { type: "started"; reason: SessionActionReason }
  | { type: "done"; reason: SessionActionReason }
  | { type: "failed" };

/** The leader's claim, kept in localStorage */
interface SessionActionMarker {
  at: number;
  tab: string;
  reason: SessionActionReason;
}

/** The last action this tab ran, kept in sessionStorage */
interface SessionActionAttempt {
  at: number;
  reason: SessionActionReason;
  /** What the action was about, e.g. the identity provider session it tried to adopt */
  key?: string;
  /** Set once the sign-in came back healthy after the action */
  resolved?: boolean;
}

/** The parts of a BroadcastChannel the coordinator uses */
interface ChannelLike {
  postMessage: (message: unknown) => void;
  close: () => void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Browser facilities the coordinator uses, injectable for tests */
interface SessionActionEnv {
  /** Shared across the app's tabs (localStorage) */
  local: StorageLike | null;
  /** This tab only (sessionStorage) */
  session: StorageLike | null;
  /** Web Locks (`navigator.locks`), when available */
  locks?: {
    request: <T>(name: string, callback: () => T | Promise<T>) => Promise<T>;
  } | null;
  /** Open the app's BroadcastChannel, when available */
  openChannel?: (() => ChannelLike | null) | null;
  /** Subscribe to other tabs' localStorage writes, when available */
  onStorage?:
    | ((
        listener: (event: {
          key: string | null;
          newValue: string | null;
        }) => void,
      ) => () => void)
    | null;
  now: () => number;
}

const NAME = "omni.auth.session-action";
const MARKER_KEY = `${NAME}.marker`;
const DONE_KEY = `${NAME}.done`;
const TAB_KEY = `${NAME}.tab`;
const ATTEMPT_KEY = `${NAME}.attempt`;

/**
 * How long a leader's claim holds the other tabs back. A silent sign-in round
 * trip takes a few seconds; past this the leader is taken to be stuck (on the
 * identity provider's sign-in page, or closed) and waiting tabs show a sign-in
 * prompt instead
 */
const MARKER_TTL_MS = 30_000;

const safeGet = (storage: StorageLike | null, key: string): string | null => {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const safeSet = (storage: StorageLike | null, key: string, value: string) => {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage unavailable (private mode, quota): coordination degrades to per tab
  }
};

const safeRemove = (storage: StorageLike | null, key: string) => {
  try {
    storage?.removeItem(key);
  } catch {
    // See safeSet
  }
};

const parse = <T>(raw: string | null): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

/** The browser's own facilities, or nulls where a browser lacks them */
const browserEnv = (): SessionActionEnv => {
  const hasWindow = typeof window !== "undefined";
  const storage = (pick: () => Storage): StorageLike | null => {
    try {
      return hasWindow ? pick() : null;
    } catch {
      return null;
    }
  };
  const locks =
    typeof navigator !== "undefined" && navigator.locks
      ? {
          request: <T>(name: string, callback: () => T | Promise<T>) =>
            navigator.locks.request(name, callback) as Promise<T>,
        }
      : null;

  return {
    local: storage(() => window.localStorage),
    session: storage(() => window.sessionStorage),
    locks,
    openChannel:
      typeof BroadcastChannel !== "undefined"
        ? () => new BroadcastChannel(NAME) as unknown as ChannelLike
        : null,
    onStorage: hasWindow
      ? (listener) => {
          const handler = (event: StorageEvent) =>
            listener({ key: event.key, newValue: event.newValue });
          window.addEventListener("storage", handler);
          return () => window.removeEventListener("storage", handler);
        }
      : null,
    now: Date.now,
  };
};

/** This tab's id: kept in sessionStorage so it survives the sign-in round trip */
const tabId = (env: SessionActionEnv): string => {
  const existing = safeGet(env.session, TAB_KEY);
  if (existing) return existing;
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${env.now()}-${Math.random().toString(36).slice(2)}`;
  safeSet(env.session, TAB_KEY, id);
  return id;
};

/** The leader's claim, while it still holds the other tabs back */
const liveMarker = (env: SessionActionEnv): SessionActionMarker | null => {
  const marker = parse<SessionActionMarker>(safeGet(env.local, MARKER_KEY));
  return marker && env.now() - marker.at < MARKER_TTL_MS ? marker : null;
};

const post = (env: SessionActionEnv, message: SessionActionMessage) => {
  const channel = env.openChannel?.();
  if (!channel) return;
  try {
    channel.postMessage(message);
  } finally {
    channel.close();
  }
};

/**
 * Claim the right to run a session action for every tab of the app. True when
 * this tab is the leader: no other tab has a live claim (a claim this tab made
 * earlier, before its own sign-in round trip, counts as its own)
 * @param reason - What the action is for
 * @param env - Browser facilities
 */
const claimSessionAction = async (
  reason: SessionActionReason,
  env: SessionActionEnv = browserEnv(),
): Promise<boolean> => {
  const tab = tabId(env);
  const claim = () => {
    const marker = liveMarker(env);
    if (marker && marker.tab !== tab) return false;
    safeSet(
      env.local,
      MARKER_KEY,
      JSON.stringify({
        at: env.now(),
        tab,
        reason,
      } satisfies SessionActionMarker),
    );
    return true;
  };

  let isLeader: boolean;
  try {
    isLeader = env.locks
      ? await env.locks.request(`${NAME}.lock`, claim)
      : claim();
  } catch {
    isLeader = claim();
  }

  if (isLeader) post(env, { type: "started", reason });
  return isLeader;
};

/**
 * The leader's action completed: release the other tabs, which reload (or, after
 * a sign-out, sign out too). Only this tab's own claim is released, so a page
 * that merely looks signed in can never cut another tab's sign-in short
 * @param reason - What the action was for
 * @param env - Browser facilities
 * @returns Whether this tab held a claim to release
 */
const completeSessionAction = (
  reason: SessionActionReason,
  env: SessionActionEnv = browserEnv(),
): boolean => {
  const marker = parse<SessionActionMarker>(safeGet(env.local, MARKER_KEY));
  if (!marker || marker.tab !== tabId(env)) return false;

  safeSet(
    env.local,
    DONE_KEY,
    JSON.stringify({ at: env.now(), reason: marker.reason ?? reason }),
  );
  safeRemove(env.local, MARKER_KEY);
  post(env, { type: "done", reason: marker.reason ?? reason });
  return true;
};

/**
 * The leader's action did not restore the sign-in: release the other tabs to
 * show a sign-in prompt rather than wait out the claim
 * @param env - Browser facilities
 */
const failSessionAction = (env: SessionActionEnv = browserEnv()) => {
  const marker = parse<SessionActionMarker>(safeGet(env.local, MARKER_KEY));
  if (!marker || marker.tab !== tabId(env)) return;

  safeRemove(env.local, MARKER_KEY);
  post(env, { type: "failed" });
};

/**
 * Whether another tab completed a session action after `since`, so this tab
 * only needs to reload to pick up the restored sign-in
 * @param since - Usually when this page loaded
 * @param env - Browser facilities
 */
const sessionActionDoneSince = (
  since: number,
  env: SessionActionEnv = browserEnv(),
): boolean => {
  const done = parse<{ at: number }>(safeGet(env.local, DONE_KEY));
  return !!done && done.at > since;
};

/**
 * Remaining time on another tab's live claim, or 0 when none holds the tabs back
 * @param env - Browser facilities
 */
const sessionActionWaitMs = (env: SessionActionEnv = browserEnv()): number => {
  const marker = liveMarker(env);
  return marker ? Math.max(0, MARKER_TTL_MS - (env.now() - marker.at)) : 0;
};

/** Record the action this tab is about to run (survives its sign-in round trip) */
const recordSessionAttempt = (
  attempt: Omit<SessionActionAttempt, "at">,
  env: SessionActionEnv = browserEnv(),
) => {
  safeSet(
    env.session,
    ATTEMPT_KEY,
    JSON.stringify({
      ...attempt,
      at: env.now(),
    } satisfies SessionActionAttempt),
  );
};

/** The last action this tab ran, if any */
const lastSessionAttempt = (
  env: SessionActionEnv = browserEnv(),
): SessionActionAttempt | null =>
  parse<SessionActionAttempt>(safeGet(env.session, ATTEMPT_KEY));

/**
 * Mark this tab's last action resolved once its sign-in is healthy again. It
 * is kept (not forgotten) so the loop guards still see what it was for
 */
const resolveSessionAttempt = (env: SessionActionEnv = browserEnv()) => {
  const attempt = lastSessionAttempt(env);
  if (!attempt || attempt.resolved) return;
  safeSet(
    env.session,
    ATTEMPT_KEY,
    JSON.stringify({
      ...attempt,
      resolved: true,
    } satisfies SessionActionAttempt),
  );
};

/**
 * Listen for other tabs' session actions finishing. `done` carries the
 * leader's reason; without a BroadcastChannel, the marker's removal stands in
 * for `done`
 * @param listener - Called with each message
 * @param env - Browser facilities
 * @returns Unsubscribe
 */
const subscribeSessionActions = (
  listener: (message: SessionActionMessage) => void,
  env: SessionActionEnv = browserEnv(),
): (() => void) => {
  const channel = env.openChannel?.() ?? null;
  if (channel) {
    channel.onmessage = (event) => {
      const data = event.data as SessionActionMessage | null;
      if (data && typeof data === "object" && "type" in data) listener(data);
    };
  }

  const stopStorage = channel
    ? null
    : (env.onStorage?.((event) => {
        if (event.key !== MARKER_KEY || event.newValue !== null) return;
        const done = parse<{ reason?: SessionActionReason }>(
          safeGet(env.local, DONE_KEY),
        );
        listener({ type: "done", reason: done?.reason ?? "ended" });
      }) ?? null);

  return () => {
    if (channel) {
      channel.onmessage = null;
      channel.close();
    }
    stopStorage?.();
  };
};

/**
 * Start a sign-in redirect unless another tab already has one under way, so
 * two tabs never overwrite each other's sign-in state (`state_mismatch`).
 * Use it where a page starts a sign-in on its own, such as a sign-in page that
 * redirects on load. A waiting tab reloads once the other tab's sign-in
 * completes, and calls `onWaitExpired` if it never does (show a sign-in button)
 * @param start - Starts the sign-in redirect (e.g. `authClient.signIn.social`)
 * @param options.onWaitExpired - Another tab's sign-in did not complete in time
 * @returns Whether this tab started the sign-in or is waiting on another tab
 */
const startSignInOnce = async (
  start: () => unknown,
  { onWaitExpired }: { onWaitExpired?: () => void } = {},
  env: SessionActionEnv = browserEnv(),
): Promise<"leading" | "following"> => {
  if (await claimSessionAction("sign-in", env)) {
    recordSessionAttempt({ reason: "sign-in" }, env);
    try {
      await start();
    } catch (err) {
      failSessionAction(env);
      throw err;
    }
    return "leading";
  }

  const stop = subscribeSessionActions((message) => {
    stop();
    clearTimeout(timer);
    if (message.type === "done") window.location.reload();
    else onWaitExpired?.();
  }, env);
  const timer = setTimeout(() => {
    stop();
    onWaitExpired?.();
  }, sessionActionWaitMs(env) || MARKER_TTL_MS);

  return "following";
};

export type { SessionActionEnv, SessionActionMessage, SessionActionReason };
export {
  MARKER_TTL_MS,
  claimSessionAction,
  completeSessionAction,
  failSessionAction,
  lastSessionAttempt,
  recordSessionAttempt,
  resolveSessionAttempt,
  sessionActionDoneSince,
  sessionActionWaitMs,
  startSignInOnce,
  subscribeSessionActions,
};
