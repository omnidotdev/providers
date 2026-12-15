import type { Resolver } from "./host";
import type { Transport } from "./transport";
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
export declare const safeFetch: (input: string | URL, options?: SafeFetchOptions) => Promise<SafeFetchResponse>;
