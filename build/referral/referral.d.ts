/**
 * Partner referral cookie, shared by every Omni surface that captures a
 * partner link (`?ref=<code>`) and by Gatekeeper, which reads it when a new
 * account is created.
 *
 * The codes live in the first-party `omni_ref` cookie for 30 days, spanning
 * the shared domain (e.g. `.omni.dev`) so a code captured on omni.dev reaches
 * sign-up on identity.omni.dev.
 *
 * The cookie keeps the most recent distinct codes, newest first, at most
 * `REFERRAL_COOKIE_MAX_CODES`, joined by `REFERRAL_CODES_SEPARATOR` (`.`), e.g.
 * `omni_ref=newest.older.oldest`. A `.` never appears in a code and is
 * cookie-safe without encoding. A single-code value (the original format) is
 * read as a list of one. Outside sites often append their own `?ref=<site>`
 * tag, and the browser cannot tell that from a partner code, so a new value is
 * pushed to the front instead of replacing the rest. A consumer that knows the
 * real partner codes (Mantle) credits the newest one that is an active partner
 * code, so only another partner's link replaces a partner's code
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
 * `document.cookie`), newest first. A browser can send the cookie twice (a
 * host-only and a domain copy), so the first copy holding a valid code wins
 * @param cookieHeader - The raw cookie string
 * @returns Up to `REFERRAL_COOKIE_MAX_CODES` normalized codes, or an empty list
 */
export declare const referralCodesFromCookieHeader: (cookieHeader: string | null | undefined) => string[];
/**
 * The newest referral code carried by a `Cookie` request header (or
 * `document.cookie`). See referralCodesFromCookieHeader for the full list
 * @param cookieHeader - The raw cookie string
 * @returns The newest normalized code, or null
 */
export declare const referralCodeFromCookieHeader: (cookieHeader: string | null | undefined) => string | null;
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
 * codes (newest first). A list is normalized, deduplicated, capped at
 * `REFERRAL_COOKIE_MAX_CODES` and joined by `REFERRAL_CODES_SEPARATOR`
 * @param codes - A normalized code (see normalizeReferralCode), or codes newest first
 * @param location - The page's hostname and protocol
 * @param domain - Shared domain, default `omni.dev`
 */
export declare const serializeReferralCookie: (codes: string | readonly string[], { hostname, protocol }: {
    hostname: string;
    protocol: string;
}, domain?: string) => string;
/** The parts of `document` the capture reads and writes */
export interface ReferralCaptureTarget {
    location: Pick<Location, "search" | "hostname" | "protocol">;
    cookie: string;
}
/**
 * Store a valid `?ref=` code from the current URL at the front of the
 * referral cookie, keeping the most recent distinct older codes (at most
 * `REFERRAL_COOKIE_MAX_CODES` in all) and refreshing the 30-day lifetime. A
 * code already held moves to the front. Other query params are left alone.
 * Call once per page load in the browser
 * @param target - Defaults to `document`
 * @param domain - Shared domain, default `omni.dev`
 * @returns The stored code, or null when the URL carried no valid code
 */
export declare const captureReferral: (target?: ReferralCaptureTarget, domain?: string) => string | null;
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
