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
"signed-out"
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
type SessionActionMessage = {
    type: "started";
    reason: SessionActionReason;
} | {
    type: "done";
    reason: SessionActionReason;
} | {
    type: "failed";
};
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
    onmessage: ((event: {
        data: unknown;
    }) => void) | null;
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
    onStorage?: ((listener: (event: {
        key: string | null;
        newValue: string | null;
    }) => void) => () => void) | null;
    now: () => number;
}
/**
 * How long a leader's claim holds the other tabs back. A silent sign-in round
 * trip takes a few seconds; past this the leader is taken to be stuck (on the
 * identity provider's sign-in page, or closed) and waiting tabs show a sign-in
 * prompt instead
 */
declare const MARKER_TTL_MS = 30000;
/**
 * Claim the right to run a session action for every tab of the app. True when
 * this tab is the leader: no other tab has a live claim (a claim this tab made
 * earlier, before its own sign-in round trip, counts as its own)
 * @param reason - What the action is for
 * @param env - Browser facilities
 */
declare const claimSessionAction: (reason: SessionActionReason, env?: SessionActionEnv) => Promise<boolean>;
/**
 * The leader's action completed: release the other tabs, which reload (or, after
 * a sign-out, sign out too). Only this tab's own claim is released, so a page
 * that merely looks signed in can never cut another tab's sign-in short
 * @param reason - What the action was for
 * @param env - Browser facilities
 * @returns Whether this tab held a claim to release
 */
declare const completeSessionAction: (reason: SessionActionReason, env?: SessionActionEnv) => boolean;
/**
 * The leader's action did not restore the sign-in: release the other tabs to
 * show a sign-in prompt rather than wait out the claim
 * @param env - Browser facilities
 */
declare const failSessionAction: (env?: SessionActionEnv) => void;
/**
 * Whether another tab completed a session action after `since`, so this tab
 * only needs to reload to pick up the restored sign-in
 * @param since - Usually when this page loaded
 * @param env - Browser facilities
 */
declare const sessionActionDoneSince: (since: number, env?: SessionActionEnv) => boolean;
/**
 * Remaining time on another tab's live claim, or 0 when none holds the tabs back
 * @param env - Browser facilities
 */
declare const sessionActionWaitMs: (env?: SessionActionEnv) => number;
/** Record the action this tab is about to run (survives its sign-in round trip) */
declare const recordSessionAttempt: (attempt: Omit<SessionActionAttempt, "at">, env?: SessionActionEnv) => void;
/** The last action this tab ran, if any */
declare const lastSessionAttempt: (env?: SessionActionEnv) => SessionActionAttempt | null;
/**
 * Mark this tab's last action resolved once its sign-in is healthy again. It
 * is kept (not forgotten) so the loop guards still see what it was for
 */
declare const resolveSessionAttempt: (env?: SessionActionEnv) => void;
/**
 * Listen for other tabs' session actions finishing. `done` carries the
 * leader's reason; without a BroadcastChannel, the marker's removal stands in
 * for `done`
 * @param listener - Called with each message
 * @param env - Browser facilities
 * @returns Unsubscribe
 */
declare const subscribeSessionActions: (listener: (message: SessionActionMessage) => void, env?: SessionActionEnv) => (() => void);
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
declare const startSignInOnce: (start: () => unknown, { onWaitExpired }?: {
    onWaitExpired?: () => void;
}, env?: SessionActionEnv) => Promise<"leading" | "following">;
export type { SessionActionEnv, SessionActionMessage, SessionActionReason };
export { MARKER_TTL_MS, claimSessionAction, completeSessionAction, failSessionAction, lastSessionAttempt, recordSessionAttempt, resolveSessionAttempt, sessionActionDoneSince, sessionActionWaitMs, startSignInOnce, subscribeSessionActions, };
