import { useCallback, useEffect, useRef, useState } from "react";

import { needsSignIn } from "../auth/sessionStatus";
import {
  MARKER_TTL_MS,
  claimSessionAction,
  completeSessionAction,
  failSessionAction,
  lastSessionAttempt,
  recordSessionAttempt,
  resolveSessionAttempt,
  sessionActionDoneSince,
  sessionActionWaitMs,
  subscribeSessionActions,
} from "./sessionRecovery";

import type { AuthStatus } from "../auth/sessionStatus";
import type { SessionActionReason } from "./sessionRecovery";

/** The part of `fetch` the check uses */
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** What the identity provider says about the calling browser */
type IdentityCheck =
  /** The browser is signed in to the identity provider as the app's account */
  | "same"
  /** The browser is signed in as a different account than the app's */
  | "switched"
  /**
   * Same account, but a different identity provider session than the one the
   * app's sign-in belongs to. This alone does not mean the sign-in ended: the
   * identity provider keeps the old session, or moves the app's tokens to the
   * new one, when the browser signs in again elsewhere. Only a fresh
   * `getAuth` can tell
   */
  | "session-changed"
  /** The browser is signed out of the identity provider */
  | "signed-out"
  /** No answer (network error, outage, or an identity provider without the endpoint) */
  | "unknown";

/** The identity provider's answer, with the fingerprint of its current session */
interface IdentityAnswer {
  result: IdentityCheck;
  /** Fingerprint of the browser's current identity provider session, when given */
  sessionHash?: string;
}

/**
 * Ask the identity provider which account (and session) the browser is signed
 * in as, and compare it with the app's own sign-in
 */
const readIdentity = async (
  authBaseUrl: string,
  subject: string,
  fetchImpl: FetchLike,
  idpSessionHash?: string | null,
): Promise<IdentityAnswer> => {
  try {
    const res = await fetchImpl(
      `${authBaseUrl.replace(/\/+$/, "")}/api/session/current`,
      { credentials: "include", cache: "no-store" },
    );

    if (res.status === 401) return { result: "signed-out" };
    if (!res.ok) return { result: "unknown" };

    const body = (await res.json()) as {
      data?: { sub?: unknown; sessionHash?: unknown };
    };
    const sub = body.data?.sub;
    if (typeof sub !== "string" || !sub) return { result: "unknown" };
    if (sub !== subject) return { result: "switched" };

    const sessionHash = body.data?.sessionHash;
    if (
      typeof sessionHash === "string" &&
      sessionHash &&
      idpSessionHash &&
      sessionHash !== idpSessionHash
    ) {
      return { result: "session-changed", sessionHash };
    }

    return { result: "same" };
  } catch {
    return { result: "unknown" };
  }
};

/**
 * Ask the identity provider which account the browser is signed in as and
 * compare it with the app's own session. Anything but a clear answer is
 * "unknown", so an outage never signs anyone out
 * @param authBaseUrl - Identity provider base URL (e.g. https://identity.omni.dev)
 * @param subject - The identity provider subject the app's session belongs to
 * @param fetchImpl - Fetch implementation (tests)
 * @param idpSessionHash - Fingerprint of the identity provider session the
 *   app's sign-in belongs to (`getAuth`'s `idpSessionHash`); when given, a
 *   different current session for the same account is "session-changed"
 */
const checkIdentity = async (
  authBaseUrl: string,
  subject: string,
  fetchImpl: FetchLike = fetch,
  idpSessionHash?: string | null,
): Promise<IdentityCheck> =>
  (await readIdentity(authBaseUrl, subject, fetchImpl, idpSessionHash)).result;

/**
 * Following a switch or sign-out acts at most once a minute per tab, so a
 * sign-in that lands on the same mismatch cannot loop
 */
const FOLLOW_COOLDOWN_MS = 60 * 1000;

/**
 * A tab that restored an ended sign-in this recently and finds it ended again
 * shows a sign-in prompt instead of redirecting again (no loops)
 */
const RESTORE_WINDOW_MS = 2 * 60 * 1000;

/** How the app's sign-in stands from the browser's side */
type SessionRecoveryState =
  /** Nothing to do: render the page */
  | "idle"
  /** The sign-in is being restored, here or in another tab: render a short wait state */
  | "restoring"
  /** The sign-in could not be restored on its own: render a "Sign in again" prompt */
  | "failed";

interface UseIdentitySyncOptions {
  /** Identity provider base URL; the hook does nothing when unset */
  authBaseUrl: string | undefined;
  /**
   * Identity provider subject of the app's session (`identityProviderId`);
   * the hook does nothing while the app is signed out
   */
  subject: string | null | undefined;
  /**
   * `getAuth`'s `authStatus` for the session. A `degraded` or `ended` sign-in
   * is restored once (silently while the identity provider session lives),
   * coordinated so exactly one tab redirects
   */
  authStatus?: AuthStatus | null;
  /**
   * `getAuth`'s `idpSessionHash`: lets the check notice the identity provider
   * session changed even when the account stayed the same, which loads the
   * session again (`recheck`) rather than restoring it outright
   */
  idpSessionHash?: string | null;
  /** The browser signed out of the identity provider: end the app's session locally (not federated) */
  // biome-ignore lint/suspicious/noConfusingVoidType: callback may be sync or async
  onSignedOut: () => void | Promise<unknown>;
  /**
   * The browser is signed in to the identity provider as another account: sign
   * the app in again, which completes without a prompt as the active account
   */
  // biome-ignore lint/suspicious/noConfusingVoidType: callback may be sync or async
  onSwitched: () => void | Promise<unknown>;
  /**
   * Restore an ended sign-in for the same account (a sign-in redirect back to
   * this page). Defaults to `onSwitched`, which does exactly that
   */
  // biome-ignore lint/suspicious/noConfusingVoidType: callback may be sync or async
  onRestore?: () => void | Promise<unknown>;
  /**
   * Load the session again (e.g. `router.invalidate()`), so `getAuth` judges
   * the sign-in afresh. Used once before restoring a `degraded` sign-in in
   * case it was only a refresh race, and when the identity provider session
   * changed for the same account: the sign-in is restored only if the fresh
   * `authStatus` comes back `degraded` or `ended`. Without it a changed
   * session is left to the next page load's `getAuth`
   */
  recheck?: () => Promise<unknown>;
  /** How often to check while the tab is visible (default 5 min) */
  intervalMs?: number;
}

interface UseIdentitySyncResult {
  /** What the page should render for the sign-in (see `SessionRecoveryState`) */
  recovery: SessionRecoveryState;
  /** Restore the sign-in now, for a "Sign in again" button */
  signInAgain: () => Promise<void>;
}

/**
 * Keep the app signed in as the same account as the identity provider, and
 * restore a sign-in that ended.
 *
 * Apps keep their own session after signing in, so without this a browser
 * can be signed in to two apps as two different accounts, stay signed in to
 * one after signing out in another, or keep using a sign-in whose identity
 * provider session ended. Checks on mount, when the tab becomes visible
 * again, and on an interval while visible. When another account is active
 * or the browser signed out, or when `getAuth` reports the sign-in `degraded`
 * or `ended`, exactly one tab of the app acts (signs out, or signs in again)
 * and the others follow once it is done, so tabs never race each other's
 * sign-in. A different identity provider
 * session for the same account only loads the sign-in again (`recheck`),
 * since the identity provider keeps the app's tokens across a sign-in made
 * elsewhere. A restore that already ran and did
 * not help shows a prompt (`recovery: "failed"`) instead of looping
 */
function useIdentitySync({
  authBaseUrl,
  subject,
  authStatus,
  idpSessionHash,
  onSignedOut,
  onSwitched,
  onRestore,
  recheck,
  intervalMs = 5 * 60 * 1000,
}: UseIdentitySyncOptions): UseIdentitySyncResult {
  const [recovery, setRecovery] = useState<SessionRecoveryState>(() =>
    subject && needsSignIn(authStatus) ? "restoring" : "idle",
  );
  const [hasRechecked, setHasRechecked] = useState(false);

  const latest = useRef({
    onSignedOut,
    onSwitched,
    onRestore,
    recheck,
  });
  latest.current = { onSignedOut, onSwitched, onRestore, recheck };

  // Set while this tab runs or waits on an action, so checks do not pile up
  const isActing = useRef(false);
  const recoveryRef = useRef(recovery);
  recoveryRef.current = recovery;
  const loadedAt = useRef(Date.now());
  // The identity provider session this page last loaded the sign-in again for
  const recheckedSessionHash = useRef<string | undefined>(undefined);
  const waitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  /** Wait on another tab's action; show the prompt if it never completes */
  const follow = useCallback((waitMs: number) => {
    setRecovery("restoring");
    clearTimeout(waitTimer.current);
    waitTimer.current = setTimeout(() => {
      setRecovery("failed");
      isActing.current = false;
    }, waitMs || MARKER_TTL_MS);
  }, []);

  /** Run a sign-in or sign-out action once across every tab of the app */
  const act = useCallback(
    async (
      reason: SessionActionReason,
      { key, force = false }: { key?: string; force?: boolean } = {},
    ) => {
      if (isActing.current && !force) return;
      isActing.current = true;

      // Another tab already restored the sign-in since this page loaded
      if (
        !force &&
        reason !== "signed-out" &&
        sessionActionDoneSince(loadedAt.current)
      ) {
        window.location.reload();
        return;
      }

      if (!(await claimSessionAction(reason))) {
        follow(sessionActionWaitMs());
        return;
      }

      recordSessionAttempt({ reason, key });
      if (reason !== "signed-out") setRecovery("restoring");

      const { onSignedOut, onSwitched, onRestore } = latest.current;
      try {
        if (reason === "signed-out") {
          await onSignedOut();
          // Nothing comes back to this page to finish a sign-out
          completeSessionAction(reason);
        } else if (reason === "switched") {
          await onSwitched();
        } else {
          await (onRestore ?? onSwitched)();
        }
      } catch {
        failSessionAction();
        setRecovery("failed");
        isActing.current = false;
      }
    },
    [follow],
  );

  // Other tabs finishing: reload into the restored sign-in, or sign out too
  useEffect(() => {
    if (!subject) return;

    return subscribeSessionActions((message) => {
      if (message.type === "started") return;
      // Only a tab waiting on the action, or one whose own restore failed, follows it
      if (!isActing.current && recoveryRef.current === "idle") return;
      clearTimeout(waitTimer.current);

      if (message.type === "failed") {
        setRecovery("failed");
        isActing.current = false;
      } else if (message.reason === "signed-out") {
        void latest.current.onSignedOut();
      } else {
        window.location.reload();
      }
    });
  }, [subject]);

  // A healthy page: finish this tab's own restore, if it ran one
  useEffect(() => {
    if (!subject || needsSignIn(authStatus)) return;
    completeSessionAction("ended");
    resolveSessionAttempt();
    if (!isActing.current) setRecovery("idle");
  }, [subject, authStatus]);

  // The sign-in ended: restore it once, or prompt if restoring did not help
  useEffect(() => {
    if (!subject || !needsSignIn(authStatus)) return;

    setRecovery((current) => (current === "idle" ? "restoring" : current));

    // A refresh race looks degraded for a moment: load the session once more
    const { recheck: recheckSession } = latest.current;
    if (authStatus === "degraded" && recheckSession && !hasRechecked) {
      void recheckSession()
        .catch(() => undefined)
        .finally(() => setHasRechecked(true));
      return;
    }

    const attempt = lastSessionAttempt();
    if (
      attempt &&
      !attempt.resolved &&
      attempt.reason !== "signed-out" &&
      Date.now() - attempt.at < RESTORE_WINDOW_MS
    ) {
      // This tab already tried and the sign-in is still not back
      failSessionAction();
      setRecovery("failed");
      return;
    }

    void act("ended");
  }, [subject, authStatus, hasRechecked, act]);

  // Ask the identity provider whether the browser still matches the app
  useEffect(() => {
    if (!authBaseUrl || !subject || needsSignIn(authStatus)) return;

    let lastCheck = 0;

    const check = async () => {
      if (isActing.current || document.visibilityState !== "visible") return;
      // Focus events can arrive in bursts
      if (Date.now() - lastCheck < 30 * 1000) return;
      lastCheck = Date.now();

      const { result, sessionHash } = await readIdentity(
        authBaseUrl,
        subject,
        fetch,
        idpSessionHash,
      );
      if (result === "same" || result === "unknown") return;

      if (result === "session-changed") {
        // A changed session is not an ended sign-in: load the sign-in again
        // once per session and let a `degraded` or `ended` verdict restore it
        const { recheck: recheckSession } = latest.current;
        if (!recheckSession || recheckedSessionHash.current === sessionHash)
          return;
        recheckedSessionHash.current = sessionHash;
        await recheckSession().catch(() => undefined);
        return;
      }

      const attempt = lastSessionAttempt();

      if (
        attempt?.reason === result &&
        Date.now() - attempt.at < FOLLOW_COOLDOWN_MS
      ) {
        return;
      }
      void act(result);
    };

    void check();
    const id = setInterval(check, intervalMs);
    const onVisibilityChange = () => void check();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [authBaseUrl, subject, authStatus, idpSessionHash, intervalMs, act]);

  useEffect(() => () => clearTimeout(waitTimer.current), []);

  const signInAgain = useCallback(() => act("ended", { force: true }), [act]);

  return { recovery, signInAgain };
}

export type {
  IdentityCheck,
  SessionRecoveryState,
  UseIdentitySyncOptions,
  UseIdentitySyncResult,
};
export { checkIdentity, useIdentitySync };
