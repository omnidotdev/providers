/**
 * Partner referral cookie (`omni_ref`): capture `?ref=<code>` in the browser,
 * build its attributes for a server cookie helper, and read it back from a
 * `Cookie` header. Dependency-free and safe in both browser and server
 * consumers
 */
export {
  REFERRAL_COOKIE_DOMAIN,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_NAME,
  captureReferral,
  normalizeReferralCode,
  referralCodeFromCookieHeader,
  referralCookieAttributes,
  serializeReferralCookie,
} from "./referral";

export type {
  ReferralCaptureTarget,
  ReferralCookieAttributes,
} from "./referral";
