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
export type ImageReviewStatus =
  | "pending"
  | "approved"
  | "refused"
  | "expired"
  | "missing"
  | "unknown";

const TIMEOUT_MS = 20_000;

const SETTLED = new Set<string>(["pending", "approved", "refused", "expired"]);

const ask = (
  contentHash: string,
  config: ImageReviewConfig,
  suffix = "",
): Promise<Response> =>
  (config.fetchImpl ?? fetch)(
    `${config.url?.replace(/\/+$/, "")}/v1/reviews/${encodeURIComponent(contentHash)}${suffix}`,
    {
      headers: { "x-api-key": config.apiKey ?? "" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );

/** The hash an image is reviewed under: sha256 of the bytes that were checked */
export const imageReviewHash = async (bytes: Uint8Array): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};

/**
 * Ask what was decided about a refused image. Never throws
 * @param contentHash - From {@link imageReviewHash}.
 * @param config - See Less URL and key.
 */
export const getImageReview = async (
  contentHash: string,
  config: ImageReviewConfig,
): Promise<ImageReviewStatus> => {
  if (!config.url || !config.apiKey) return "unknown";

  try {
    const res = await ask(contentHash, config);

    if (res.status === 404) return "missing";
    if (!res.ok) return "unknown";

    const { status } = (await res.json()) as { status?: string };

    return status && SETTLED.has(status)
      ? (status as ImageReviewStatus)
      : "unknown";
  } catch {
    return "unknown";
  }
};

/**
 * Collect an approved image, checked against the hash it was held under. Null
 * when it is no longer kept, "unknown" when it can't be fetched right now
 * @param contentHash - From {@link imageReviewHash}.
 * @param config - See Less URL and key.
 */
export const getApprovedImage = async (
  contentHash: string,
  config: ImageReviewConfig,
): Promise<Uint8Array | null | "unknown"> => {
  if (!config.url || !config.apiKey) return "unknown";

  try {
    const res = await ask(contentHash, config, "/image");

    if (res.status === 404) return null;
    if (!res.ok) return "unknown";

    const bytes = new Uint8Array(await res.arrayBuffer());

    return (await imageReviewHash(bytes)) === contentHash ? bytes : null;
  } catch {
    return "unknown";
  }
};
