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
export const REFERRAL_COOKIE_NAME = "omni_ref";

/** 30 days, in seconds */
export const REFERRAL_COOKIE_MAX_AGE = 2_592_000;

/** Domain whose hosts share the cookie unless a consumer names another */
export const REFERRAL_COOKIE_DOMAIN = "omni.dev";

/** Most codes the cookie keeps */
export const REFERRAL_COOKIE_MAX_CODES = 3;

/** Joins codes in the cookie value; outside the code alphabet `[a-z0-9-]` */
export const REFERRAL_CODES_SEPARATOR = ".";

/**
 * Joins a code to its capture time (base-36 epoch seconds) in the cookie
 * value; outside the code alphabet `[a-z0-9-]`
 */
export const REFERRAL_CAPTURED_AT_SEPARATOR = "~";

const CODE_PATTERN = /^[a-z0-9-]{2,40}$/;

// Base-36 epoch seconds; 8 digits reach far past any real capture time
const CAPTURED_AT_PATTERN = /^[0-9a-z]{1,8}$/;

const MAX_AGE_MS = REFERRAL_COOKIE_MAX_AGE * 1000;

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
export const normalizeReferralCode = (raw: unknown): string | null => {
  const text =
    typeof raw === "number" && Number.isFinite(raw) ? String(raw) : raw;
  if (typeof text !== "string") return null;

  const code = text.trim().toLowerCase();

  return CODE_PATTERN.test(code) ? code : null;
};

const decode = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

/**
 * Whether a code captured at `capturedAt` still counts at `now`
 * @param capturedAt - Capture time, epoch milliseconds
 * @param now - Current time, epoch milliseconds
 */
const isFresh = (capturedAt: number, now: number): boolean =>
  now - capturedAt <= MAX_AGE_MS;

/**
 * Normalize, deduplicate (first occurrence wins), drop expired entries and
 * cap a list of entries. A bare string is a code captured `now`
 * @param entries - Candidate entries, newest first
 * @param now - Current time, epoch milliseconds
 */
const mergeReferralEntries = (
  entries: readonly (string | ReferralCookieEntry)[],
  now: number,
): ReferralCookieEntry[] => {
  const merged: ReferralCookieEntry[] = [];

  for (const entry of entries) {
    const { code: raw, capturedAt } =
      typeof entry === "string" ? { code: entry, capturedAt: now } : entry;
    const code = normalizeReferralCode(raw);
    if (!code || !Number.isFinite(capturedAt) || !isFresh(capturedAt, now))
      continue;
    if (merged.some((kept) => kept.code === code)) continue;

    // A capture time ahead of this clock (a skewed writer) counts as now
    merged.push({ code, capturedAt: Math.min(capturedAt, now) });
    if (merged.length === REFERRAL_COOKIE_MAX_CODES) break;
  }

  return merged;
};

/**
 * One `code~capturedAt` entry of a cookie value. An entry without a capture
 * time (the earlier formats) reads as captured `now`; one with a malformed
 * capture time is not an entry
 * @param part - One entry, decoded
 * @param now - Current time, epoch milliseconds
 */
const entryFromPart = (
  part: string,
  now: number,
): ReferralCookieEntry | null => {
  const separator = part.indexOf(REFERRAL_CAPTURED_AT_SEPARATOR);
  if (separator === -1) return { code: part, capturedAt: now };

  const capturedAt = part
    .slice(separator + 1)
    .trim()
    .toLowerCase();
  if (!CAPTURED_AT_PATTERN.test(capturedAt)) return null;

  return {
    code: part.slice(0, separator),
    capturedAt: Number.parseInt(capturedAt, 36) * 1000,
  };
};

/**
 * Entries held by one cookie value, newest first, deduplicated, unexpired and
 * capped. A single-code value (the original format) reads as a list of one
 * @param value - Raw cookie value, still URI-encoded
 * @param now - Current time, epoch milliseconds
 */
const entriesFromCookieValue = (
  value: string,
  now: number,
): ReferralCookieEntry[] => {
  const decoded = decode(value);
  if (decoded === null) return [];

  return mergeReferralEntries(
    decoded
      .split(REFERRAL_CODES_SEPARATOR)
      .map((part) => entryFromPart(part, now))
      .filter((entry): entry is ReferralCookieEntry => entry !== null),
    now,
  );
};

/**
 * The unexpired entries carried by a `Cookie` header, newest first. A browser
 * can send the cookie twice (a host-only and a domain copy), so the first
 * copy holding an unexpired valid code wins
 * @param cookieHeader - The raw cookie string
 * @param now - Current time, epoch milliseconds
 */
const entriesFromCookieHeader = (
  cookieHeader: string | null | undefined,
  now: number,
): ReferralCookieEntry[] => {
  if (!cookieHeader) return [];

  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1) continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME) continue;

    const entries = entriesFromCookieValue(
      pair.slice(separator + 1).trim(),
      now,
    );
    if (entries.length) return entries;
  }

  return [];
};

/**
 * The referral codes carried by a `Cookie` request header (or
 * `document.cookie`), newest first, keeping only codes captured within the
 * last 30 days. A browser can send the cookie twice (a host-only and a domain
 * copy), so the first copy holding an unexpired valid code wins
 * @param cookieHeader - The raw cookie string
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns Up to `REFERRAL_COOKIE_MAX_CODES` normalized codes, or an empty list
 */
export const referralCodesFromCookieHeader = (
  cookieHeader: string | null | undefined,
  now: number = Date.now(),
): string[] =>
  entriesFromCookieHeader(cookieHeader, now).map(({ code }) => code);

/**
 * The newest referral code carried by a `Cookie` request header (or
 * `document.cookie`) that was captured within the last 30 days. See
 * referralCodesFromCookieHeader for the full list
 * @param cookieHeader - The raw cookie string
 * @param now - Current time, epoch milliseconds, default `Date.now()`
 * @returns The newest normalized code, or null
 */
export const referralCodeFromCookieHeader = (
  cookieHeader: string | null | undefined,
  now: number = Date.now(),
): string | null => referralCodesFromCookieHeader(cookieHeader, now)[0] ?? null;

/**
 * The cookie value for merged entries (see mergeReferralEntries), each as
 * `code~capturedAt` with the capture time in base-36 epoch seconds
 * @param entries - Merged entries, newest first
 */
const cookieValue = (entries: readonly ReferralCookieEntry[]): string =>
  entries
    .map(
      ({ code, capturedAt }) =>
        `${code}${REFERRAL_CAPTURED_AT_SEPARATOR}${Math.floor(capturedAt / 1000).toString(36)}`,
    )
    .join(REFERRAL_CODES_SEPARATOR);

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
export const capturedReferralCookieValue = (
  code: unknown,
  cookieHeader: string | null | undefined,
  now: number = Date.now(),
): string | null => {
  const captured = normalizeReferralCode(code);
  if (!captured) return null;

  return cookieValue(
    mergeReferralEntries(
      [
        { code: captured, capturedAt: now },
        ...entriesFromCookieHeader(cookieHeader, now),
      ],
      now,
    ),
  );
};

/**
 * Attributes for the referral cookie on a given host
 * @param options.hostname - Host the cookie is set from
 * @param options.secure - Whether the page or request is HTTPS
 * @param options.domain - Shared domain, default `omni.dev`
 */
export const referralCookieAttributes = ({
  hostname,
  secure,
  domain = REFERRAL_COOKIE_DOMAIN,
}: {
  hostname: string;
  secure: boolean;
  domain?: string;
}): ReferralCookieAttributes => {
  const host = hostname.toLowerCase();
  const shared = domain.toLowerCase();
  const sharesDomain = host === shared || host.endsWith(`.${shared}`);

  return {
    domain: sharesDomain ? `.${shared}` : undefined,
    path: "/",
    maxAge: REFERRAL_COOKIE_MAX_AGE,
    sameSite: secure ? "none" : "lax",
    secure,
    httpOnly: false,
  };
};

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
export const serializeReferralCookie = (
  codes: string | readonly (string | ReferralCookieEntry)[],
  { hostname, protocol }: { hostname: string; protocol: string },
  domain?: string,
  now: number = Date.now(),
): string => {
  const entries = mergeReferralEntries(
    typeof codes === "string" ? [codes] : codes,
    now,
  );
  const newest = Math.max(...entries.map(({ capturedAt }) => capturedAt));

  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain,
  });

  // Count down from the newest capture, so the cookie never outlives its
  // codes; nothing left to keep clears it
  const maxAge = entries.length
    ? Math.max(0, attributes.maxAge - Math.floor((now - newest) / 1000))
    : 0;

  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(cookieValue(entries))}`,
    ...(attributes.domain ? [`Domain=${attributes.domain}`] : []),
    `Path=${attributes.path}`,
    `Max-Age=${maxAge}`,
    `SameSite=${attributes.sameSite === "none" ? "None" : "Lax"}`,
    ...(attributes.secure ? ["Secure"] : []),
  ].join("; ");
};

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
export const captureReferral = (
  target: ReferralCaptureTarget = document,
  domain?: string,
  now: number = Date.now(),
): string | null => {
  const code = normalizeReferralCode(
    new URLSearchParams(target.location.search).get("ref"),
  );
  if (!code) return null;

  target.cookie = serializeReferralCookie(
    [{ code, capturedAt: now }, ...entriesFromCookieHeader(target.cookie, now)],
    target.location,
    domain,
    now,
  );

  return code;
};

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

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
export const canonicalReferralEmail = (email: string): string => {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return address;

  let local = address.slice(0, at);
  let host = address.slice(at + 1);

  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);

  if (GMAIL_DOMAINS.has(host)) {
    host = "gmail.com";
    local = local.replaceAll(".", "") || local;
  }

  return `${local}@${host}`;
};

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
export const referralEmailSha256 = async (
  email: string,
  { canonical = false }: { canonical?: boolean } = {},
): Promise<string> => {
  const value = canonical
    ? canonicalReferralEmail(email)
    : email.trim().toLowerCase();
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};
