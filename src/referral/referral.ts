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
export const REFERRAL_COOKIE_NAME = "omni_ref";

/** 30 days, in seconds */
export const REFERRAL_COOKIE_MAX_AGE = 2_592_000;

/** Domain whose hosts share the cookie unless a consumer names another */
export const REFERRAL_COOKIE_DOMAIN = "omni.dev";

/** Most codes the cookie keeps */
export const REFERRAL_COOKIE_MAX_CODES = 3;

/** Joins codes in the cookie value; outside the code alphabet `[a-z0-9-]` */
export const REFERRAL_CODES_SEPARATOR = ".";

const CODE_PATTERN = /^[a-z0-9-]{2,40}$/;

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
 * Normalize, deduplicate (first occurrence wins) and cap a list of codes,
 * dropping anything that is not a code
 * @param codes - Candidate codes, newest first
 */
const mergeReferralCodes = (codes: readonly unknown[]): string[] => {
  const merged: string[] = [];

  for (const raw of codes) {
    const code = normalizeReferralCode(raw);
    if (code && !merged.includes(code)) merged.push(code);
    if (merged.length === REFERRAL_COOKIE_MAX_CODES) break;
  }

  return merged;
};

/**
 * Codes held by one cookie value, newest first, deduplicated and capped. A
 * single-code value (the original format) reads as a list of one
 * @param value - Raw cookie value, still URI-encoded
 */
const codesFromCookieValue = (value: string): string[] => {
  const decoded = decode(value);
  if (decoded === null) return [];

  return mergeReferralCodes(decoded.split(REFERRAL_CODES_SEPARATOR));
};

/**
 * The referral codes carried by a `Cookie` request header (or
 * `document.cookie`), newest first. A browser can send the cookie twice (a
 * host-only and a domain copy), so the first copy holding a valid code wins
 * @param cookieHeader - The raw cookie string
 * @returns Up to `REFERRAL_COOKIE_MAX_CODES` normalized codes, or an empty list
 */
export const referralCodesFromCookieHeader = (
  cookieHeader: string | null | undefined,
): string[] => {
  if (!cookieHeader) return [];

  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1) continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME) continue;

    const codes = codesFromCookieValue(pair.slice(separator + 1).trim());
    if (codes.length) return codes;
  }

  return [];
};

/**
 * The newest referral code carried by a `Cookie` request header (or
 * `document.cookie`). See referralCodesFromCookieHeader for the full list
 * @param cookieHeader - The raw cookie string
 * @returns The newest normalized code, or null
 */
export const referralCodeFromCookieHeader = (
  cookieHeader: string | null | undefined,
): string | null => referralCodesFromCookieHeader(cookieHeader)[0] ?? null;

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
 * codes (newest first). A list is normalized, deduplicated, capped at
 * `REFERRAL_COOKIE_MAX_CODES` and joined by `REFERRAL_CODES_SEPARATOR`
 * @param codes - A normalized code (see normalizeReferralCode), or codes newest first
 * @param location - The page's hostname and protocol
 * @param domain - Shared domain, default `omni.dev`
 */
export const serializeReferralCookie = (
  codes: string | readonly string[],
  { hostname, protocol }: { hostname: string; protocol: string },
  domain?: string,
): string => {
  const value =
    typeof codes === "string"
      ? codes
      : mergeReferralCodes(codes).join(REFERRAL_CODES_SEPARATOR);

  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain,
  });

  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(value)}`,
    ...(attributes.domain ? [`Domain=${attributes.domain}`] : []),
    `Path=${attributes.path}`,
    `Max-Age=${attributes.maxAge}`,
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
 * referral cookie, keeping the most recent distinct older codes (at most
 * `REFERRAL_COOKIE_MAX_CODES` in all) and refreshing the 30-day lifetime. A
 * code already held moves to the front. Other query params are left alone.
 * Call once per page load in the browser
 * @param target - Defaults to `document`
 * @param domain - Shared domain, default `omni.dev`
 * @returns The stored code, or null when the URL carried no valid code
 */
export const captureReferral = (
  target: ReferralCaptureTarget = document,
  domain?: string,
): string | null => {
  const code = normalizeReferralCode(
    new URLSearchParams(target.location.search).get("ref"),
  );
  if (!code) return null;

  target.cookie = serializeReferralCookie(
    [code, ...referralCodesFromCookieHeader(target.cookie)],
    target.location,
    domain,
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
