// src/referral/referral.ts
var REFERRAL_COOKIE_NAME = "omni_ref";
var REFERRAL_COOKIE_MAX_AGE = 2592000;
var REFERRAL_COOKIE_DOMAIN = "omni.dev";
var REFERRAL_COOKIE_MAX_CODES = 3;
var REFERRAL_CODES_SEPARATOR = ".";
var CODE_PATTERN = /^[a-z0-9-]{2,40}$/;
var normalizeReferralCode = (raw) => {
  const text = typeof raw === "number" && Number.isFinite(raw) ? String(raw) : raw;
  if (typeof text !== "string")
    return null;
  const code = text.trim().toLowerCase();
  return CODE_PATTERN.test(code) ? code : null;
};
var decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};
var mergeReferralCodes = (codes) => {
  const merged = [];
  for (const raw of codes) {
    const code = normalizeReferralCode(raw);
    if (code && !merged.includes(code))
      merged.push(code);
    if (merged.length === REFERRAL_COOKIE_MAX_CODES)
      break;
  }
  return merged;
};
var codesFromCookieValue = (value) => {
  const decoded = decode(value);
  if (decoded === null)
    return [];
  return mergeReferralCodes(decoded.split(REFERRAL_CODES_SEPARATOR));
};
var referralCodesFromCookieHeader = (cookieHeader) => {
  if (!cookieHeader)
    return [];
  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1)
      continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME)
      continue;
    const codes = codesFromCookieValue(pair.slice(separator + 1).trim());
    if (codes.length)
      return codes;
  }
  return [];
};
var referralCodeFromCookieHeader = (cookieHeader) => referralCodesFromCookieHeader(cookieHeader)[0] ?? null;
var referralCookieAttributes = ({
  hostname,
  secure,
  domain = REFERRAL_COOKIE_DOMAIN
}) => {
  const host = hostname.toLowerCase();
  const shared = domain.toLowerCase();
  const sharesDomain = host === shared || host.endsWith(`.${shared}`);
  return {
    domain: sharesDomain ? `.${shared}` : undefined,
    path: "/",
    maxAge: REFERRAL_COOKIE_MAX_AGE,
    sameSite: secure ? "none" : "lax",
    secure,
    httpOnly: false
  };
};
var serializeReferralCookie = (codes, { hostname, protocol }, domain) => {
  const value = typeof codes === "string" ? codes : mergeReferralCodes(codes).join(REFERRAL_CODES_SEPARATOR);
  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain
  });
  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(value)}`,
    ...attributes.domain ? [`Domain=${attributes.domain}`] : [],
    `Path=${attributes.path}`,
    `Max-Age=${attributes.maxAge}`,
    `SameSite=${attributes.sameSite === "none" ? "None" : "Lax"}`,
    ...attributes.secure ? ["Secure"] : []
  ].join("; ");
};
var captureReferral = (target = document, domain) => {
  const code = normalizeReferralCode(new URLSearchParams(target.location.search).get("ref"));
  if (!code)
    return null;
  target.cookie = serializeReferralCookie([code, ...referralCodesFromCookieHeader(target.cookie)], target.location, domain);
  return code;
};
var GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
var canonicalReferralEmail = (email) => {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1)
    return address;
  let local = address.slice(0, at);
  let host = address.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0)
    local = local.slice(0, plus);
  if (GMAIL_DOMAINS.has(host)) {
    host = "gmail.com";
    local = local.replaceAll(".", "") || local;
  }
  return `${local}@${host}`;
};
var referralEmailSha256 = async (email, { canonical = false } = {}) => {
  const value = canonical ? canonicalReferralEmail(email) : email.trim().toLowerCase();
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};
export {
  REFERRAL_CODES_SEPARATOR,
  REFERRAL_COOKIE_DOMAIN,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_MAX_CODES,
  REFERRAL_COOKIE_NAME,
  canonicalReferralEmail,
  captureReferral,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCodesFromCookieHeader,
  referralCookieAttributes,
  referralEmailSha256,
  serializeReferralCookie
};
