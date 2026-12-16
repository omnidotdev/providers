import type { AuthStatus } from "../auth/sessionStatus";
/** The part of `fetch` the check uses */
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
/** What the identity provider says about the calling browser */
type IdentityCheck = 
/** The browser is signed in to the identity provider as the app's account */
"same"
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
declare const checkIdentity: (authBaseUrl: string, subject: string, fetchImpl?: FetchLike, idpSessionHash?: string | null) => Promise<IdentityCheck>;
/** How the app's sign-in stands from the browser's side */
type SessionRecoveryState = 
/** Nothing to do: render the page */
"idle"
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
    onSignedOut: () => void | Promise<unknown>;
    /**
     * The browser is signed in to the identity provider as another account: sign
     * the app in again, which completes without a prompt as the active account
     */
    onSwitched: () => void | Promise<unknown>;
    /**
     * Restore an ended sign-in for the same account (a sign-in redirect back to
     * this page). Defaults to `onSwitched`, which does exactly that
     */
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
declare function useIdentitySync({ authBaseUrl, subject, authStatus, idpSessionHash, onSignedOut, onSwitched, onRestore, recheck, intervalMs, }: UseIdentitySyncOptions): UseIdentitySyncResult;
export type { IdentityCheck, SessionRecoveryState, UseIdentitySyncOptions, UseIdentitySyncResult, };
export { checkIdentity, useIdentitySync };
