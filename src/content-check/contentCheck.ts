/**
 * What people are told when Omni's content check refuses something they
 * added, or cannot check it right now. One set of codes and messages for
 * every product, server and browser alike, so a refusal always reads the same
 * and is never mistaken for a glitch or an outage.
 *
 * The copy never names the service that ran the check, a category, a score,
 * or a case id: those stay in server-side logs
 */

/** The content didn't pass the check */
export const CONTENT_REFUSED = "content_refused";

/** The check couldn't run (an outage or missing config); trying again may work */
export const SCREENING_UNAVAILABLE = "screening_unavailable";

/**
 * The content didn't pass the check, so it is held until a person looks at it.
 * It isn't live, but nothing went wrong: it appears once approved
 */
export const CONTENT_UNDER_REVIEW = "under_review";

export type ContentCheckCode =
  | typeof CONTENT_REFUSED
  | typeof CONTENT_UNDER_REVIEW
  | typeof SCREENING_UNAVAILABLE;

/** Where someone who thinks a refusal is a mistake writes */
export const CONTENT_SUPPORT_EMAIL = "support@omni.dev";

/** {@link CONTENT_SUPPORT_EMAIL} as a link target */
export const CONTENT_SUPPORT_MAILTO = `mailto:${CONTENT_SUPPORT_EMAIL}`;

/**
 * What was checked, for the wording: one image, one of several attached to a
 * message, a video, some text, or anything else
 */
export type ContentKind =
  | "image"
  | "attached-image"
  | "video"
  | "text"
  | "content";

export interface ContentCheckCopyOptions {
  /** What was checked. Defaults to `content` */
  kind?: ContentKind;
  /** Add "Nothing was charged." (a paid action that was stopped) */
  nothingCharged?: boolean;
}

/** The parts of a content check message, for a UI that lays them out itself */
export interface ContentCheckCopy {
  code: ContentCheckCode;
  /** What happened, e.g. "This image didn't pass Omni's content check." */
  summary: string;
  /** What to do next, e.g. "Try a different image." */
  nextStep: string;
  /** "Nothing was charged.", when asked for */
  charge?: string;
  /** The address to write to when the refusal seems wrong (refusals only) */
  supportEmail?: string;
  /**
   * The support line up to the address, "If you think this is a mistake,
   * contact", for a UI that links the address (refusals only)
   */
  supportLead?: string;
  /** The support line, ending in {@link CONTENT_SUPPORT_EMAIL} (refusals only) */
  supportLine?: string;
  /** Everything above as one plain-text message, e.g. for an API error body */
  message: string;
}

const REFUSED_SUMMARY: Record<ContentKind, string> = {
  image: "This image didn't pass Omni's content check.",
  "attached-image":
    "One of the attached images didn't pass Omni's content check.",
  video: "This video didn't pass Omni's content check.",
  text: "This text didn't pass Omni's content check.",
  content: "This didn't pass Omni's content check.",
};

const REFUSED_NEXT_STEP: Record<ContentKind, string> = {
  image: "Try a different image.",
  "attached-image": "Remove it and try a different one.",
  video: "Try a different video.",
  text: "Try different wording.",
  content: "Try something different.",
};

const UNAVAILABLE_SUMMARY: Record<ContentKind, string> = {
  image: "This image couldn't be checked right now.",
  "attached-image": "The attached images couldn't be checked right now.",
  video: "This video couldn't be checked right now.",
  text: "This text couldn't be checked right now.",
  content: "This couldn't be checked right now.",
};

const UNAVAILABLE_NEXT_STEP: Record<ContentKind, string> = {
  image: "Try again in a moment.",
  "attached-image": "Try again in a moment, or send without them.",
  video: "Try again in a moment.",
  text: "Try again in a moment.",
  content: "Try again in a moment.",
};

const NOUN: Record<ContentKind, string> = {
  image: "image",
  "attached-image": "image",
  video: "video",
  text: "text",
  content: "content",
};

const REVIEW_NEXT_STEP =
  "It will be added once it's approved, and we'll let you know.";

const SUPPORT_LINE_LEAD = "If you think this is a mistake, contact";

const NOTHING_CHARGED = "Nothing was charged.";

/**
 * The message for a content check outcome, in parts and as one string
 * @param code - A refusal, held content, or an unavailable check.
 * @param options - What was checked, and whether to say nothing was charged.
 */
export const contentCheckCopy = (
  code: ContentCheckCode,
  options: ContentCheckCopyOptions = {},
): ContentCheckCopy => {
  const kind = options.kind ?? "content";
  const charge = options.nothingCharged ? NOTHING_CHARGED : undefined;

  if (code === SCREENING_UNAVAILABLE) {
    const summary = UNAVAILABLE_SUMMARY[kind];
    const nextStep = UNAVAILABLE_NEXT_STEP[kind];

    return {
      code,
      summary,
      nextStep,
      ...(charge && { charge }),
      message: [summary, nextStep, charge].filter(Boolean).join(" "),
    };
  }

  if (code === CONTENT_UNDER_REVIEW) {
    const summary = `Your ${NOUN[kind]} is under review.`;

    return {
      code,
      summary,
      nextStep: REVIEW_NEXT_STEP,
      ...(charge && { charge }),
      message: [summary, REVIEW_NEXT_STEP, charge].filter(Boolean).join(" "),
    };
  }

  const summary = REFUSED_SUMMARY[kind];
  const nextStep = REFUSED_NEXT_STEP[kind];
  const supportLine = `${SUPPORT_LINE_LEAD} ${CONTENT_SUPPORT_EMAIL}.`;

  return {
    code: CONTENT_REFUSED,
    summary,
    nextStep,
    ...(charge && { charge }),
    supportEmail: CONTENT_SUPPORT_EMAIL,
    supportLead: SUPPORT_LINE_LEAD,
    supportLine,
    message: [summary, nextStep, charge, supportLine].filter(Boolean).join(" "),
  };
};

/**
 * The plain-text message for a content check outcome
 * @param code - A refusal, held content, or an unavailable check.
 * @param options - What was checked, and whether to say nothing was charged.
 */
export const contentCheckMessage = (
  code: ContentCheckCode,
  options?: ContentCheckCopyOptions,
): string => contentCheckCopy(code, options).message;

/** How a review ended: approved, refused, or never decided in time */
export type ContentReviewOutcome = "approved" | "refused" | "expired";

export interface ContentReviewOutcomeOptions {
  /** What was reviewed. Defaults to `content` */
  kind?: ContentKind;
  /** Approved, but it could not be added (it was no longer kept, say) */
  notAdded?: boolean;
}

/**
 * The message that tells someone how a review ended, e.g. for a notification.
 * Every outcome gets one, so nobody is left waiting
 * @param outcome - How the review ended.
 * @param options - What was reviewed, and whether it could not be added.
 */
export const contentReviewMessage = (
  outcome: ContentReviewOutcome,
  { kind = "content", notAdded = false }: ContentReviewOutcomeOptions = {},
): string => {
  const noun = NOUN[kind];

  if (outcome === "approved")
    return notAdded
      ? `Your ${noun} was approved, but we couldn't add it. Please add it again.`
      : `Your ${noun} was approved and is now live.`;
  if (outcome === "refused")
    return `Your ${noun} was reviewed and can't be used. ${REFUSED_NEXT_STEP[kind === "attached-image" ? "image" : kind]} ${SUPPORT_LINE_LEAD} ${CONTENT_SUPPORT_EMAIL}.`;

  return `We couldn't finish reviewing your ${noun}. Please add it again.`;
};

/**
 * HTTP status for each outcome: refused and held content are 422 (neither went
 * live), an unavailable check 503
 */
export const CONTENT_CHECK_STATUS: Record<ContentCheckCode, 422 | 503> = {
  [CONTENT_REFUSED]: 422,
  [CONTENT_UNDER_REVIEW]: 422,
  [SCREENING_UNAVAILABLE]: 503,
};

export interface ContentCheckRefusal {
  ok: false;
  status: 422 | 503;
  code: ContentCheckCode;
  error: string;
}

/**
 * A REST refusal for a content check outcome: status, code, and message,
 * ready for a `{ code, error }` response body
 * @param code - A refusal, held content, or an unavailable check.
 * @param options - What was checked, and whether to say nothing was charged.
 */
export const contentCheckRefusal = (
  code: ContentCheckCode,
  options?: ContentCheckCopyOptions,
): ContentCheckRefusal => ({
  ok: false,
  status: CONTENT_CHECK_STATUS[code],
  code,
  error: contentCheckMessage(code, options),
});

/**
 * The GraphQL `extensions.code` for an outcome. GraphQL error codes are upper
 * case across the fleet (`CONTENT_REFUSED`, `UNDER_REVIEW`,
 * `SCREENING_UNAVAILABLE`)
 */
export const contentCheckGraphQLCode = (
  code: ContentCheckCode,
): Uppercase<ContentCheckCode> =>
  code.toUpperCase() as Uppercase<ContentCheckCode>;

/** Whether a value is one of the shared codes, exactly */
export const isContentCheckCode = (value: unknown): value is ContentCheckCode =>
  value === CONTENT_REFUSED ||
  value === CONTENT_UNDER_REVIEW ||
  value === SCREENING_UNAVAILABLE;

/**
 * Codes products sent before the shared set, read as the shared ones so a
 * client keeps working while its API rolls forward
 */
const LEGACY_CODES: Record<string, ContentCheckCode> = {
  image_refused: CONTENT_REFUSED,
  image_rejected: CONTENT_REFUSED,
  content_flagged: CONTENT_REFUSED,
  image_check_unavailable: SCREENING_UNAVAILABLE,
  moderation_unavailable: SCREENING_UNAVAILABLE,
};

/**
 * Read a REST or GraphQL code (any case, older codes included) as a shared
 * code, or null when it is not a content check outcome
 */
export const toContentCheckCode = (value: unknown): ContentCheckCode | null => {
  if (typeof value !== "string") return null;

  const code = value.toLowerCase();

  if (isContentCheckCode(code)) return code;

  return LEGACY_CODES[code] ?? null;
};

const MAX_DEPTH = 4;

const readCode = (value: unknown, depth: number): ContentCheckCode | null => {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") return toContentCheckCode(value);
  if (typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const direct = toContentCheckCode(record.code);

  if (direct) return direct;

  const errors = Array.isArray(record.errors) ? record.errors : [];

  for (const candidate of [
    record.extensions,
    record.body,
    record.response,
    record.cause,
    ...errors,
  ]) {
    const found = readCode(candidate, depth + 1);

    if (found) return found;
  }

  return null;
};

/**
 * Find a content check outcome on whatever a failed call produced: an error
 * with a `code`, a `{ code, error }` response body, a GraphQL error (its
 * `extensions.code`, or a client error's `response.errors`), an error's
 * `cause`, or a bare code. Null when it is something else
 */
export const contentCheckCodeOf = (value: unknown): ContentCheckCode | null =>
  readCode(value, 0);
