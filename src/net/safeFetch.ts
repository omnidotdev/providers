import { SafeFetchError, formatBytes, formatSeconds } from "./errors";
import { assertPublicHost, resolveWithDns } from "./host";
import { nodeTransport } from "./transport";
import { checkUrl, isTrustedHost } from "./url";

import type { Resolver } from "./host";
import type { Transport, TransportResponse } from "./transport";
import type { UrlPolicy } from "./url";

/** How to send a request for a user-supplied URL, and how far to trust it */
export interface SafeFetchOptions extends UrlPolicy {
  /** HTTP method (default GET) */
  method?: string;
  /**
   * Request headers. `host` is always the URL's own host, and
   * `accept-encoding` is always what the transport can decode. On a redirect
   * to another origin, `authorization`, `cookie`, and `proxy-authorization`
   * are dropped
   */
  headers?: Record<string, string>;
  /** Request body; dropped when a redirect turns the request into a GET */
  body?: string | Uint8Array;
  /**
   * Redirects to follow (default 0). Every hop is checked like the first:
   * policy, name, and every resolved address. With 0, any redirect fails
   * with `redirect`
   */
  maxRedirects?: number;
  /** Deadline for the whole exchange, every hop and the body included (default 10 seconds) */
  timeoutMs?: number;
  /**
   * Largest body to read, after decompression (default 1 MB), or a function
   * choosing the cap by the response's media type (`text/html`)
   */
  maxBytes?: number | ((contentType: string) => number);
  /**
   * Past the cap, keep the first `maxBytes` and stop reading instead of
   * failing with `too_large` (default false). For reading a page's head, or
   * draining a webhook receiver's answer
   */
  truncate?: boolean;
  /** Fail with `bad_status` unless the final status is 2xx (default false) */
  requireOk?: boolean;
  /**
   * Media types to read, lowercase (`text/html`, or `image/*` for a whole
   * type). Anything else fails with `content_type` before the body is read.
   * Default any
   */
  contentTypes?: readonly string[];
  /** Stops the fetch early (the caller gave up); fails with `aborted` */
  signal?: AbortSignal;
  /** Name resolution (default: system DNS, the name made absolute) */
  resolve?: Resolver;
  /** How a checked request is sent (default: `node:http` and `node:https`, pinned) */
  transport?: Transport;
}

/** A fully read response */
export interface SafeFetchResponse {
  status: number;
  headers: Headers;
  /** Where the body was read from, after redirects */
  url: URL;
  /** The media type, lowercase and without parameters (`text/html`), or empty */
  contentType: string;
  /** The content type's `charset` parameter, lowercase, when the server named one */
  charset: string | null;
  body: Uint8Array;
  /** Whether the body was cut at the cap (only with `truncate`) */
  truncated: boolean;
  /** The body as text, in the charset the server named, else UTF-8 */
  text: () => string;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 1024 * 1024;

const DEFAULT_HEADERS: Record<string, string> = {
  accept: "*/*",
  "user-agent": "Mozilla/5.0 (compatible; OmniFetch/1.0; +https://omni.dev)",
};

/** Encodings the default transport decodes */
const ACCEPT_ENCODING = "gzip, deflate, br";

/** Headers that carry a credential and must not follow a redirect off-origin */
const CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization"];

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Reject when `signal` aborts, so a stalled step cannot outlive the deadline */
const untilAborted = <T>(
  promise: Promise<T>,
  signal: AbortSignal,
  timedOut: () => SafeFetchError,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(timedOut());
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort);
    });
  });

/**
 * Read a body up to `maxBytes`, refusing anything larger, or with `truncate`
 * keeping only the first `maxBytes`
 */
const readBody = async (
  response: TransportResponse,
  { maxBytes, truncate }: { maxBytes: number; truncate: boolean },
  signal: AbortSignal,
  stopped: () => SafeFetchError,
): Promise<{ bytes: Uint8Array; truncated: boolean }> => {
  const tooLarge = () =>
    new SafeFetchError(
      "too_large",
      `The response is larger than ${formatBytes(maxBytes)}`,
    );

  const declared = Number(response.headers.get("content-length") ?? "");
  if (!truncate && Number.isFinite(declared) && declared > maxBytes)
    throw tooLarge();

  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  const iterator = response.body[Symbol.asyncIterator]();

  for (;;) {
    const { done, value } = await untilAborted(
      iterator.next(),
      signal,
      stopped,
    );
    if (done) break;

    if (total + value.byteLength > maxBytes) {
      if (!truncate) throw tooLarge();
      chunks.push(value.subarray(0, maxBytes - total));
      total = maxBytes;
      truncated = true;
      break;
    }

    total += value.byteLength;
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { bytes, truncated };
};

/** The `charset` parameter of a content type, lowercase, or null */
const charsetOf = (contentType: string): string | null =>
  contentType.match(/charset\s*=\s*["']?([\w.:-]+)/i)?.[1]?.toLowerCase() ??
  null;

/** Decode bytes in the named charset, else UTF-8 */
const decodeText = (bytes: Uint8Array, charset: string | null): string => {
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
};

const matchesType = (mediaType: string, patterns: readonly string[]) =>
  patterns.some((pattern) => {
    const wanted = pattern.toLowerCase();
    return wanted.endsWith("/*")
      ? mediaType.startsWith(wanted.slice(0, -1))
      : mediaType === wanted;
  });

/** A copy of lowercase headers without the named ones */
const withoutHeaders = (
  headers: Record<string, string>,
  names: readonly string[],
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).filter(([name]) => !names.includes(name)),
  );

/** Lowercase request headers, with the ones the fetch owns set or removed */
const requestHeaders = (
  headers: Record<string, string> | undefined,
): Record<string, string> => {
  const merged: Record<string, string> = { ...DEFAULT_HEADERS };

  for (const [name, value] of Object.entries(headers ?? {}))
    merged[name.toLowerCase()] = value;

  // the transport sets the host from the URL and the length from the body
  delete merged.host;
  delete merged["content-length"];
  merged["accept-encoding"] = ACCEPT_ENCODING;

  return merged;
};

/**
 * Fetch a user-supplied URL without letting it reach anything but the public
 * internet. The URL is checked against the policy, its host is resolved, and
 * every address must be public; the connection then goes to exactly those
 * addresses, with the original host name as Host and TLS server name, so a
 * second DNS answer cannot swap in a private address (DNS rebinding) and the
 * certificate is still verified against the name. Redirects are followed only
 * when asked, each hop checked like the first. One deadline covers the whole
 * exchange, the body is cut off past a size cap, and nothing identifying is
 * sent unless the caller adds it.
 * @param input - The URL as entered, or a parsed URL.
 * @param options - Request, policy, and limits; the defaults are strict.
 * @returns The status, headers, final URL, and body.
 * @throws SafeFetchError with a typed `code` and a message safe to show end
 * users.
 */
export const safeFetch = async (
  input: string | URL,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResponse> => {
  const {
    maxRedirects = 0,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    truncate = false,
    requireOk = false,
    contentTypes,
    resolve = resolveWithDns,
    transport = nodeTransport,
  } = options;

  let url = checkUrl(input, options);
  // trust holds only from the URL as entered, never gained through a redirect
  let trusted = isTrustedHost(url, options.trustedHosts);
  let method = (options.method ?? "GET").toUpperCase();
  let body =
    typeof options.body === "string"
      ? new TextEncoder().encode(options.body)
      : options.body;
  let headers = requestHeaders(options.headers);

  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([deadline.signal, options.signal])
    : deadline.signal;
  // the caller stopping it and the deadline passing read differently
  const stopped = () =>
    options.signal?.aborted && !deadline.signal.aborted
      ? new SafeFetchError("aborted", "The request was stopped")
      : new SafeFetchError(
          "timeout",
          `The address did not answer within ${formatSeconds(timeoutMs)}`,
        );

  let response: TransportResponse | null = null;

  try {
    for (let redirects = 0; ; redirects++) {
      const addresses = trusted
        ? null
        : await untilAborted(
            assertPublicHost(url, { resolve }),
            signal,
            stopped,
          );

      response = await untilAborted(
        transport({
          url,
          addresses,
          method,
          headers: {
            ...headers,
            ...(body ? { "content-length": String(body.byteLength) } : {}),
          },
          body,
          signal,
        }),
        signal,
        stopped,
      );

      const { status } = response;
      if (status < 300 || status >= 400) break;

      const location = response.headers.get("location");
      response.close();
      response = null;

      if (maxRedirects === 0)
        throw new SafeFetchError(
          "redirect",
          "The address redirected; use its final URL",
          { status },
        );
      if (!REDIRECT_STATUSES.has(status) || !location)
        throw new SafeFetchError(
          "bad_status",
          `The address answered with status ${status}`,
          { status },
        );
      if (redirects >= maxRedirects)
        throw new SafeFetchError(
          "too_many_redirects",
          "The address redirected too many times",
          { status },
        );

      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        throw new SafeFetchError(
          "invalid_url",
          "The address redirected to an invalid URL",
        );
      }

      next = checkUrl(
        next,
        trusted ? options : { ...options, trustedHosts: undefined },
      );
      trusted = trusted && isTrustedHost(next, options.trustedHosts);

      // a credential never follows a redirect to another origin
      if (next.origin !== url.origin)
        headers = withoutHeaders(headers, CREDENTIAL_HEADERS);

      // 303 turns into a GET, and so do 301 and 302 after a POST
      if (
        (status === 303 && method !== "HEAD") ||
        ((status === 301 || status === 302) && method === "POST")
      ) {
        method = "GET";
        body = undefined;
        headers = withoutHeaders(headers, ["content-type"]);
      }

      url = next;
    }

    const { status } = response;
    if (requireOk && (status < 200 || status >= 300))
      throw new SafeFetchError(
        "bad_status",
        `The address answered with status ${status}`,
        { status },
      );

    const rawType = response.headers.get("content-type") ?? "";
    const contentType = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (contentTypes && !matchesType(contentType, contentTypes))
      throw new SafeFetchError(
        "content_type",
        "The address returned a kind of content that cannot be read here",
        { status },
      );

    const cap =
      typeof maxBytes === "function" ? maxBytes(contentType) : maxBytes;
    const { bytes, truncated } =
      method === "HEAD"
        ? { bytes: new Uint8Array(), truncated: false }
        : await readBody(
            response,
            { maxBytes: cap, truncate },
            signal,
            stopped,
          );
    const charset = charsetOf(rawType);

    return {
      status,
      headers: response.headers,
      url,
      contentType,
      charset,
      body: bytes,
      truncated,
      text: () => decodeText(bytes, charset),
    };
  } catch (err) {
    if (err instanceof SafeFetchError) throw err;
    if (signal.aborted) throw stopped();

    throw new SafeFetchError("network", "The address could not be reached", {
      cause: err,
    });
  } finally {
    clearTimeout(timer);
    response?.close();
  }
};
