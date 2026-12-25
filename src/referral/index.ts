/**
 * Partner referral cookie (`omni_ref`): capture `?ref=<code>` in the browser,
 * build its attributes and value for a server cookie helper, read back from a
 * `Cookie` header the codes still within 30 days of their own click, and hash
 * emails for self-referral checks. Dependency-free and safe in both browser
 * and server consumers
 */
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
  serializeReferralCookie,
} from "./referral";

export type {
  ReferralCaptureTarget,
  ReferralCookieAttributes,
  ReferralCookieEntry,
} from "./referral";
