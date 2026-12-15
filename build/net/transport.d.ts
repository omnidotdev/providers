import type { LookupFunction } from "node:net";
/** One request for a transport to send */
export interface TransportRequest {
    url: URL;
    /**
     * The addresses already checked for this host; the connection must go to
     * one of them and nowhere else. Null for an operator-trusted host, which the
     * system resolver answers
     */
    addresses: readonly string[] | null;
    method: string;
    /** Lowercase header names; `host` is set by the transport from `url` */
    headers: Record<string, string>;
    body?: Uint8Array;
    signal: AbortSignal;
}
/** A response whose body has not been read yet */
export interface TransportResponse {
    status: number;
    headers: Headers;
    /** The decoded body (content encoding undone), in chunks */
    body: AsyncIterable<Uint8Array>;
    /** Stop reading and drop the connection */
    close: () => void;
}
/**
 * Send one request without following redirects. `safeFetch` checks every hop
 * before calling it; a replacement (for tests) must honor `addresses`
 */
export type Transport = (request: TransportRequest) => Promise<TransportResponse>;
/**
 * A socket `lookup` that answers with addresses already checked, whatever
 * name it is asked about, so a second DNS answer can never swap in a private
 * address (DNS rebinding).
 * @param addresses - The checked addresses.
 * @returns A lookup for `net.connect`, `http.request`, and the like; it fails
 * rather than fall back to DNS when no checked address fits.
 */
export declare const pinnedLookup: (addresses: readonly string[]) => LookupFunction;
/**
 * The default transport: `node:http` and `node:https` (in Node and Bun) with
 * the socket pinned to the checked addresses, the certificate verified
 * against the host name (even where an environment turns verification off),
 * and no connection reuse
 */
export declare const nodeTransport: Transport;
