// src/referral/referral.ts
var REFERRAL_COOKIE_NAME = "omni_ref";
var REFERRAL_COOKIE_MAX_AGE = 2592000;
var REFERRAL_COOKIE_DOMAIN = "omni.dev";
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
var referralCodeFromCookieHeader = (cookieHeader) => {
  if (!cookieHeader)
    return null;
  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator === -1)
      continue;
    if (pair.slice(0, separator).trim() !== REFERRAL_COOKIE_NAME)
      continue;
    const code = normalizeReferralCode(decode(pair.slice(separator + 1).trim()));
    if (code)
      return code;
  }
  return null;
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
var serializeReferralCookie = (code, { hostname, protocol }, domain) => {
  const attributes = referralCookieAttributes({
    hostname,
    secure: protocol === "https:",
    domain
  });
  return [
    `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(code)}`,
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
  target.cookie = serializeReferralCookie(code, target.location, domain);
  return code;
};
export {
  REFERRAL_COOKIE_DOMAIN,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_NAME,
  captureReferral,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCookieAttributes,
  serializeReferralCookie
};
