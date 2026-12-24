/**
 * Partner referral cookie, shared by every Omni surface that captures a
 * partner link (`?ref=<code>`) and by Gatekeeper, which reads it when a new
 * account is created.
 *
 * The code lives in the first-party `omni_ref` cookie for 30 days, spanning
 * the shared domain (e.g. `.omni.dev`) so a code captured on omni.dev reaches
 * sign-up on identity.omni.dev. The newest valid code wins (last click).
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
 * The referral code carried by a `Cookie` request header (or
 * `document.cookie`). A browser can send the cookie twice (a host-only and a
 * domain copy), so the first valid value wins
 * @param cookieHeader - The raw cookie string
 * @returns The normalized code, or null
 */
export const referralCodeFromCookieHeader = (
  cookieHeader: string | null | undefined,
): string | null => {
  if (!cookieHeader) return null;

  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1) continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME) continue;

    const code = normalizeReferralCode(
      decode(pair.slice(separator + 1).trim()),
    );
    if (code) return code;
  }

  return null;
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
 * The cookie string to assign to `document.cookie` for a code
 * @param code - A normalized code (see normalizeReferralCode)
 * @param location - The page's hostname and protocol
 * @param domain - Shared domain, default `omni.dev`
 */
export const serializeReferralCookie = (
  code: string,
  { hostname, protocol }: { hostname: string; protocol: string },
  domain?: string,
): string => {
  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain,
  });

  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(code)}`,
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
 * Store a valid `?ref=` code from the current URL in the referral cookie,
 * replacing any older code. Other query params are left alone. Call once per
 * page load in the browser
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

  target.cookie = serializeReferralCookie(code, target.location, domain);

  return code;
};
