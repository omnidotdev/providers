/**
 * What a reviewer decided about an image See Less refused, so a product can
 * hold the upload and finish it by itself once approved.
 *
 * Reviews are found by the sha256 of the exact bytes that were checked, so a
 * product keeps only that hash while it waits. Collecting an approved image
 * needs the product to be set up for pickup in the review service; until then
 * an approved image is no longer kept and {@link getApprovedImage} is null
 */
export interface ImageReviewConfig {
    /** See Less base URL */
    url: string | undefined;
    /** The product's See Less client key (`x-api-key`) */
    apiKey: string | undefined;
    /** Injectable fetch (tests) */
    fetchImpl?: typeof fetch;
}
/**
 * Where a review stands. "missing" when there is none for the image, "unknown"
 * when it can't be asked right now
 */
export type ImageReviewStatus = "pending" | "approved" | "refused" | "expired" | "missing" | "unknown";
/** The hash an image is reviewed under: sha256 of the bytes that were checked */
export declare const imageReviewHash: (bytes: Uint8Array) => Promise<string>;
/**
 * Ask what was decided about a refused image. Never throws
 * @param contentHash - From {@link imageReviewHash}.
 * @param config - See Less URL and key.
 */
export declare const getImageReview: (contentHash: string, config: ImageReviewConfig) => Promise<ImageReviewStatus>;
/**
 * Collect an approved image, checked against the hash it was held under. Null
 * when it is no longer kept, "unknown" when it can't be fetched right now
 * @param contentHash - From {@link imageReviewHash}.
 * @param config - See Less URL and key.
 */
export declare const getApprovedImage: (contentHash: string, config: ImageReviewConfig) => Promise<Uint8Array | null | "unknown">;
