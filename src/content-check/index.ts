/**
 * Shared codes and messages for content check refusals (images and video
 * screened by See Less, text by Say Less). Dependency-free and safe in both
 * browser and server consumers; thornberry's `ContentCheckNotice` renders them
 */
export {
  CONTENT_CHECK_STATUS,
  CONTENT_REFUSED,
  CONTENT_SUPPORT_EMAIL,
  CONTENT_SUPPORT_MAILTO,
  CONTENT_UNDER_REVIEW,
  SCREENING_UNAVAILABLE,
  contentCheckCodeOf,
  contentCheckCopy,
  contentCheckGraphQLCode,
  contentCheckMessage,
  contentCheckRefusal,
  contentReviewMessage,
  isContentCheckCode,
  toContentCheckCode,
} from "./contentCheck";

export type {
  ContentCheckCode,
  ContentCheckCopy,
  ContentCheckCopyOptions,
  ContentCheckRefusal,
  ContentKind,
  ContentReviewOutcome,
  ContentReviewOutcomeOptions,
} from "./contentCheck";
