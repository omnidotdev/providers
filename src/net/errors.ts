/**
 * Why a safe fetch failed. Every code is final for the URL it names: nothing
 * is retried and nothing falls back to a less careful path.
 *
 * - `invalid_url`: the URL does not parse, or a redirect named one that does not
 * - `scheme_not_allowed`: not https (or http, when the policy allows it)
 * - `credentials_in_url`: the URL carries a user name or password
 * - `query_not_allowed`: a query or fragment the policy forbids
 * - `port_not_allowed`: a port the policy does not allow
 * - `blocked_host`: a host name that only resolves on a private network, or an
 *   IP literal the policy refuses
 * - `dns_failed`: the host name did not resolve
 * - `blocked_address`: the host (or an IP literal) has an address that is not
 *   public
 * - `redirect`: the server redirected and the policy follows no redirects
 * - `too_many_redirects`: more redirects than the policy allows
 * - `bad_status`: the final status is not a success (with `requireOk`), or a
 *   redirect could not be followed
 * - `content_type`: the response is not a content type the caller reads
 * - `too_large`: the body is larger than the cap
 * - `timeout`: the whole exchange ran past its deadline
 * - `aborted`: the caller's `signal` stopped it
 * - `network`: the connection failed or dropped
 */
export type SafeFetchErrorCode =
  | "invalid_url"
  | "scheme_not_allowed"
  | "credentials_in_url"
  | "query_not_allowed"
  | "port_not_allowed"
  | "blocked_host"
  | "dns_failed"
  | "blocked_address"
  | "redirect"
  | "too_many_redirects"
  | "bad_status"
  | "content_type"
  | "too_large"
  | "timeout"
  | "aborted"
  | "network";

/**
 * A safe fetch failure. `message` is written for end users and never names an
 * internal address, host, or exception; `code` says what happened for logs and
 * for callers that word their own messages, and `cause` (when set) holds the
 * underlying error for server logs only
 */
export class SafeFetchError extends Error {
  /** What went wrong */
  readonly code: SafeFetchErrorCode;
  /** The HTTP status, when the failure is about one */
  readonly status?: number;

  constructor(
    code: SafeFetchErrorCode,
    message: string,
    options: { cause?: unknown; status?: number } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "SafeFetchError";
    this.code = code;
    if (options.status !== undefined) this.status = options.status;
  }
}

/** A byte count in plain words (1 MB, 500 KB, 10 bytes) */
export const formatBytes = (bytes: number): string => {
  const MB = 1024 * 1024;
  if (bytes >= MB) return `${Number((bytes / MB).toPrecision(3))} MB`;
  if (bytes >= 1024) return `${Number((bytes / 1024).toPrecision(3))} KB`;
  return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
};

/** A duration in plain words (10 seconds, 1 second, 0.05 seconds) */
export const formatSeconds = (ms: number): string => {
  const seconds = Number((ms / 1000).toPrecision(2));
  return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
};
