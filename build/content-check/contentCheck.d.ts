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
export declare const CONTENT_REFUSED = "content_refused";
/** The check couldn't run (an outage or missing config); trying again may work */
export declare const SCREENING_UNAVAILABLE = "screening_unavailable";
/**
 * The content didn't pass the check, so it is held until a person looks at it.
 * It isn't live, but nothing went wrong: it appears once approved
 */
export declare const CONTENT_UNDER_REVIEW = "under_review";
export type ContentCheckCode = typeof CONTENT_REFUSED | typeof CONTENT_UNDER_REVIEW | typeof SCREENING_UNAVAILABLE;
/** Where someone who thinks a refusal is a mistake writes */
export declare const CONTENT_SUPPORT_EMAIL = "support@omni.dev";
/** {@link CONTENT_SUPPORT_EMAIL} as a link target */
export declare const CONTENT_SUPPORT_MAILTO = "mailto:support@omni.dev";
/**
 * What was checked, for the wording: one image, one of several attached to a
 * message, a video, some text, or anything else
 */
export type ContentKind = "image" | "attached-image" | "video" | "text" | "content";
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
/**
 * The message for a content check outcome, in parts and as one string
 * @param code - A refusal, held content, or an unavailable check.
 * @param options - What was checked, and whether to say nothing was charged.
 */
export declare const contentCheckCopy: (code: ContentCheckCode, options?: ContentCheckCopyOptions) => ContentCheckCopy;
/**
 * The plain-text message for a content check outcome
 * @param code - A refusal, held content, or an unavailable check.
 * @param options - What was checked, and whether to say nothing was charged.
 */
export declare const contentCheckMessage: (code: ContentCheckCode, options?: ContentCheckCopyOptions) => string;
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
export declare const contentReviewMessage: (outcome: ContentReviewOutcome, { kind, notAdded }?: ContentReviewOutcomeOptions) => string;
/**
 * HTTP status for each outcome: refused and held content are 422 (neither went
 * live), an unavailable check 503
 */
export declare const CONTENT_CHECK_STATUS: Record<ContentCheckCode, 422 | 503>;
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
export declare const contentCheckRefusal: (code: ContentCheckCode, options?: ContentCheckCopyOptions) => ContentCheckRefusal;
/**
 * The GraphQL `extensions.code` for an outcome. GraphQL error codes are upper
 * case across the fleet (`CONTENT_REFUSED`, `UNDER_REVIEW`,
 * `SCREENING_UNAVAILABLE`)
 */
export declare const contentCheckGraphQLCode: (code: ContentCheckCode) => Uppercase<ContentCheckCode>;
/** Whether a value is one of the shared codes, exactly */
export declare const isContentCheckCode: (value: unknown) => value is ContentCheckCode;
/**
 * Read a REST or GraphQL code (any case, older codes included) as a shared
 * code, or null when it is not a content check outcome
 */
export declare const toContentCheckCode: (value: unknown) => ContentCheckCode | null;
/**
 * Find a content check outcome on whatever a failed call produced: an error
 * with a `code`, a `{ code, error }` response body, a GraphQL error (its
 * `extensions.code`, or a client error's `response.errors`), an error's
 * `cause`, or a bare code. Null when it is something else
 */
export declare const contentCheckCodeOf: (value: unknown) => ContentCheckCode | null;
