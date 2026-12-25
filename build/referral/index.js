// src/referral/referral.ts
var REFERRAL_COOKIE_NAME = "omni_ref";
var REFERRAL_COOKIE_MAX_AGE = 2592000;
var REFERRAL_COOKIE_DOMAIN = "omni.dev";
var REFERRAL_COOKIE_MAX_CODES = 3;
var REFERRAL_CODES_SEPARATOR = ".";
var REFERRAL_CAPTURED_AT_SEPARATOR = "~";
var CODE_PATTERN = /^[a-z0-9-]{2,40}$/;
var CAPTURED_AT_PATTERN = /^[0-9a-z]{1,8}$/;
var MAX_AGE_MS = REFERRAL_COOKIE_MAX_AGE * 1000;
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
var isFresh = (capturedAt, now) => now - capturedAt <= MAX_AGE_MS;
var mergeReferralEntries = (entries, now) => {
  const merged = [];
  for (const entry of entries) {
    const { code: raw, capturedAt } = typeof entry === "string" ? { code: entry, capturedAt: now } : entry;
    const code = normalizeReferralCode(raw);
    if (!code || !Number.isFinite(capturedAt) || !isFresh(capturedAt, now))
      continue;
    if (merged.some((kept) => kept.code === code))
      continue;
    merged.push({ code, capturedAt: Math.min(capturedAt, now) });
    if (merged.length === REFERRAL_COOKIE_MAX_CODES)
      break;
  }
  return merged;
};
var entryFromPart = (part, now) => {
  const separator = part.indexOf(REFERRAL_CAPTURED_AT_SEPARATOR);
  if (separator === -1)
    return { code: part, capturedAt: now };
  const capturedAt = part.slice(separator + 1).trim().toLowerCase();
  if (!CAPTURED_AT_PATTERN.test(capturedAt))
    return null;
  return {
    code: part.slice(0, separator),
    capturedAt: Number.parseInt(capturedAt, 36) * 1000
  };
};
var entriesFromCookieValue = (value, now) => {
  const decoded = decode(value);
  if (decoded === null)
    return [];
  return mergeReferralEntries(decoded.split(REFERRAL_CODES_SEPARATOR).map((part) => entryFromPart(part, now)).filter((entry) => entry !== null), now);
};
var entriesFromCookieHeader = (cookieHeader, now) => {
  if (!cookieHeader)
    return [];
  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1)
      continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME)
      continue;
    const entries = entriesFromCookieValue(pair.slice(separator + 1).trim(), now);
    if (entries.length)
      return entries;
  }
  return [];
};
var referralCodesFromCookieHeader = (cookieHeader, now = Date.now()) => entriesFromCookieHeader(cookieHeader, now).map(({ code }) => code);
var referralCodeFromCookieHeader = (cookieHeader, now = Date.now()) => referralCodesFromCookieHeader(cookieHeader, now)[0] ?? null;
var cookieValue = (entries) => entries.map(({ code, capturedAt }) => `${code}${REFERRAL_CAPTURED_AT_SEPARATOR}${Math.floor(capturedAt / 1000).toString(36)}`).join(REFERRAL_CODES_SEPARATOR);
var capturedReferralCookieValue = (code, cookieHeader, now = Date.now()) => {
  const captured = normalizeReferralCode(code);
  if (!captured)
    return null;
  return cookieValue(mergeReferralEntries([
    { code: captured, capturedAt: now },
    ...entriesFromCookieHeader(cookieHeader, now)
  ], now));
};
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
var serializeReferralCookie = (codes, { hostname, protocol }, domain, now = Date.now()) => {
  const entries = mergeReferralEntries(typeof codes === "string" ? [codes] : codes, now);
  const newest = Math.max(...entries.map(({ capturedAt }) => capturedAt));
  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain
  });
  const maxAge = entries.length ? Math.max(0, attributes.maxAge - Math.floor((now - newest) / 1000)) : 0;
  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(cookieValue(entries))}`,
    ...attributes.domain ? [`Domain=${attributes.domain}`] : [],
    `Path=${attributes.path}`,
    `Max-Age=${maxAge}`,
    `SameSite=${attributes.sameSite === "none" ? "None" : "Lax"}`,
    ...attributes.secure ? ["Secure"] : []
  ].join("; ");
};
var captureReferral = (target = document, domain, now = Date.now()) => {
  const code = normalizeReferralCode(new URLSearchParams(target.location.search).get("ref"));
  if (!code)
    return null;
  target.cookie = serializeReferralCookie([{ code, capturedAt: now }, ...entriesFromCookieHeader(target.cookie, now)], target.location, domain, now);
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
  REFERRAL_CAPTURED_AT_SEPARATOR,
  REFERRAL_CODES_SEPARATOR,
  REFERRAL_COOKIE_DOMAIN,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_MAX_CODES,
  REFERRAL_COOKIE_NAME,
  canonicalReferralEmail,
  captureReferral,
  capturedReferralCookieValue,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCodesFromCookieHeader,
  referralCookieAttributes,
  referralEmailSha256,
  serializeReferralCookie
};
