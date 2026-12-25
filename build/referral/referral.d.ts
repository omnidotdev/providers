/**
 * Partner referral cookie, shared by every Omni surface that captures a
 * partner link (`?ref=<code>`) and by Gatekeeper, which reads it when a new
 * account is created.
 *
 * The codes live in the first-party `omni_ref` cookie, spanning the shared
 * domain (e.g. `.omni.dev`) so a code captured on omni.dev reaches sign-up on
 * identity.omni.dev. Each code counts for 30 days after its own click: the
 * cookie stores every code's capture time, readers drop a code once it is
 * older than that, and the cookie itself expires 30 days after the newest
 * capture.
 *
 * The cookie keeps the most recent distinct codes, newest first, at most
 * `REFERRAL_COOKIE_MAX_CODES`, joined by `REFERRAL_CODES_SEPARATOR` (`.`).
 * Each entry is the code, `REFERRAL_CAPTURED_AT_SEPARATOR` (`~`), and the
 * capture time in base-36 epoch seconds, e.g.
 * `omni_ref=newest~tq0m8w.older~tpz1c0`. Neither `.` nor `~` appears in a
 * code, and both are cookie-safe without encoding. An entry without a capture
 * time (the earlier single-code and list formats) reads as captured at the
 * time of reading: such a cookie expired 30 days after it was last written,
 * so its codes are at most that old.
 *
 * Outside sites often append their own `?ref=<site>` tag, and the browser
 * cannot tell that from a partner code, so a new value is pushed to the front
 * instead of replacing the rest. A consumer that knows the real partner codes
 * (Mantle) credits the newest one that is an active partner code, so only
 * another partner's link replaces a partner's code
 *
 * Self-referral checks compare email hashes, never addresses. Consumers send
 * and compare both `emailSha256` (the plain hash, see referralEmailSha256) and
 * `emailCanonicalSha256` (the canonical hash, `{ canonical: true }`) while the
 * canonical one rolls out, so older events still match
 *
 * Over HTTPS the cookie is `SameSite=None`, so a sign-in that returns through
 * a cross-site POST (an SSO callback) still carries it. The cookie holds only
 * a public partner code, never a credential, so sending it cross-site exposes
 * nothing. Plain-HTTP local dev falls back to `SameSite=Lax`, since browsers
 * refuse `SameSite=None` without `Secure`.
 *
 * Dependency-free and safe in both browser and server consumers
 */
/** Cookie name every Omni surface uses for the partner code */
export declare const REFERRAL_COOKIE_NAME = "omni_ref";
/** 30 days, in seconds */
export declare const REFERRAL_COOKIE_MAX_AGE = 2592000;
/** Domain whose hosts share the cookie unless a consumer names another */
export declare const REFERRAL_COOKIE_DOMAIN = "omni.dev";
/** Most codes the cookie keeps */
export declare const REFERRAL_COOKIE_MAX_CODES = 3;
/** Joins codes in the cookie value; outside the code alphabet `[a-z0-9-]` */
export declare const REFERRAL_CODES_SEPARATOR = ".";
/**
 * Joins a code to its capture time (base-36 epoch seconds) in the cookie
 * value; outside the code alphabet `[a-z0-9-]`
 */
export declare const REFERRAL_CAPTURED_AT_SEPARATOR = "~";
/** A code held by the cookie and when it was captured */
export interface ReferralCookieEntry {
    /** A normalized code (see normalizeReferralCode) */
    code: string;
    /** Capture time, epoch milliseconds */
    capturedAt: number;
}
/** Cookie attributes in the shape server cookie helpers take */
export interface ReferralCookieAttributes {
    /** `.<domain>` when the host is under the shared domain, else host-only */
    domain: string | undefined;
    path: "/";
    maxAge: number;
    sameSite: "none" | "lax";
    secure: boolean;
    /** Readable by script, so a page and a server can both overwrite it */
    httpOnly: false;
}
/**
 * A referral code as stored and sent: trimmed, lowercased, and matching
 * `^[a-z0-9-]{2,40}$`. A router can parse a numeric code as a number, so a
 * finite number is read as text. Anything else is not a code
 * @param raw - Untrusted value (query parameter or cookie)
 * @returns The normalized code, or null
 */
export declare const normalizeReferralCode: (raw: unknown) => string | null;
/**
 * The referral codes carried by a `Cookie` request header (or
 * `document.cookie`), newest first, keeping only codes captured within the
 * last 30 days. A browser can send the cookie twice (a host-only and a domain
 * copy), so the first copy holding an unexpired valid code wins
 * @param cookieHeader - The raw cookie string
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns Up to `REFERRAL_COOKIE_MAX_CODES` normalized codes, or an empty list
 */
export declare const referralCodesFromCookieHeader: (cookieHeader: string | null | undefined, now?: number) => string[];
/**
 * The newest referral code carried by a `Cookie` request header (or
 * `document.cookie`) that was captured within the last 30 days. See
 * referralCodesFromCookieHeader for the full list
 * @param cookieHeader - The raw cookie string
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns The newest normalized code, or null
 */
export declare const referralCodeFromCookieHeader: (cookieHeader: string | null | undefined, now?: number) => string | null;
/**
 * The `omni_ref` value after capturing a code, for a server that sets the
 * cookie itself (pair it with referralCookieAttributes): the code goes to the
 * front, captured `now`, ahead of the unexpired codes the request already
 * carried. A code already held moves to the front with a fresh capture time;
 * the others keep theirs
 * @param code - The captured code, untrusted
 * @param cookieHeader - The request's raw `Cookie` header
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns The cookie value (cookie-safe as is), or null when the code is not valid
 */
export declare const capturedReferralCookieValue: (code: unknown, cookieHeader: string | null | undefined, now?: number) => string | null;
/**
 * Attributes for the referral cookie on a given host
 * @param options.hostname - Host the cookie is set from
 * @param options.secure - Whether the page or request is HTTPS
 * @param options.domain - Shared domain, default `omni.dev`
 */
export declare const referralCookieAttributes: ({ hostname, secure, domain, }: {
    hostname: string;
    secure: boolean;
    domain?: string;
}) => ReferralCookieAttributes;
/**
 * The cookie string to assign to `document.cookie` for one code or a list of
 * codes or entries (newest first). A bare code counts as captured `now`. The
 * list is normalized, deduplicated, cleared of codes older than 30 days,
 * capped at `REFERRAL_COOKIE_MAX_CODES` and stored with each capture time,
 * and the cookie expires 30 days after the newest capture
 * @param codes - A normalized code (see normalizeReferralCode), or codes or entries newest first
 * @param location - The page's hostname and protocol
 * @param domain - Shared domain, default `omni.dev`
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 */
export declare const serializeReferralCookie: (codes: string | readonly (string | ReferralCookieEntry)[], { hostname, protocol }: {
    hostname: string;
    protocol: string;
}, domain?: string, now?: number) => string;
/** The parts of `document` the capture reads and writes */
export interface ReferralCaptureTarget {
    location: Pick<Location, "search" | "hostname" | "protocol">;
    cookie: string;
}
/**
 * Store a valid `?ref=` code from the current URL at the front of the
 * referral cookie with the current time, keeping the most recent distinct
 * older codes that are still within 30 days of their own capture (at most
 * `REFERRAL_COOKIE_MAX_CODES` in all). A code already held moves to the front
 * with a fresh capture time; the others keep theirs, so a new capture never
 * extends an older code. Other query params are left alone. Call once per
 * page load in the browser
 * @param target - Defaults to `document`
 * @param domain - Shared domain, default `omni.dev`
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns The stored code, or null when the URL carried no valid code
 */
export declare const captureReferral: (target?: ReferralCaptureTarget, domain?: string, now?: number) => string | null;
/**
 * An email reduced to the mailbox it delivers to, for self-referral checks:
 * trimmed and lowercased, with a `+tag` dropped from the local part on every
 * domain, and for gmail.com and googlemail.com the dots dropped from the local
 * part and the domain read as gmail.com. A value without a usable `@` (no
 * local part or no domain) is only trimmed and lowercased. Never send or store
 * the result, only its hash
 * @param email - An address as entered
 * @returns The canonical address
 */
export declare const canonicalReferralEmail: (email: string) => string;
/**
 * Hex (lowercase) sha256 of an email, for self-referral checks without
 * sharing the address. Uses WebCrypto, so browsers, Bun and Node hash alike.
 * The plain hash (trimmed, lowercased) is `emailSha256`; the canonical hash
 * (see canonicalReferralEmail) is `emailCanonicalSha256`. Send and compare
 * both while the canonical one rolls out
 * @param email - An address as entered
 * @param options.canonical - Hash the canonical address, default false
 * @returns 64 lowercase hex characters
 */
export declare const referralEmailSha256: (email: string, { canonical }?: {
    canonical?: boolean;
}) => Promise<string>;
