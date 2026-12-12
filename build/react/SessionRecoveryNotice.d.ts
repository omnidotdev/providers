import type { SessionRecoveryState } from "./useIdentitySync";
export interface SessionRecoveryNoticeProps {
    /** `useIdentitySync`'s `recovery`; renders nothing while it is "idle" */
    recovery: SessionRecoveryState;
    /** `useIdentitySync`'s `signInAgain` */
    onSignIn: () => void | Promise<unknown>;
    /** App-specific styling for the wrapper */
    className?: string;
    /** App-specific styling for the heading */
    titleClassName?: string;
    /** App-specific styling for the body text */
    textClassName?: string;
    /** App-specific styling for the "Sign in again" button (e.g. the app's button variants) */
    buttonClassName?: string;
}
/**
 * What an app renders in place of a signed-in page whose sign-in ended: a
 * short wait while the sign-in is restored (here or in another tab), or a
 * "Sign in again" prompt when it could not be restored on its own. Render it
 * instead of the page whenever `recovery` is not "idle", so a dead sign-in
 * never shows as an empty or "not found" page. Headless (no styles of its
 * own) and dependency-free
 */
export declare const SessionRecoveryNotice: ({ recovery, onSignIn, className, titleClassName, textClassName, buttonClassName, }: SessionRecoveryNoticeProps) => import("react/jsx-runtime").JSX.Element | null;
