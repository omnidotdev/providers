/**
 * Partner referral cookie (`omni_ref`): capture `?ref=<code>` in the browser,
 * build its attributes for a server cookie helper, read the recent codes back
 * from a `Cookie` header, and hash emails for self-referral checks.
 * Dependency-free and safe in both browser and server
 * consumers
 */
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
  serializeReferralCookie,
} from "./referral";

export type {
  ReferralCaptureTarget,
  ReferralCookieAttributes,
} from "./referral";
