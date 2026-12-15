import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { pipeline } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

import { bareHost } from "./url";

import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import type { LookupFunction } from "node:net";
import type { Readable } from "node:stream";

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
export type Transport = (
  request: TransportRequest,
) => Promise<TransportResponse>;

/**
 * A socket `lookup` that answers with addresses already checked, whatever
 * name it is asked about, so a second DNS answer can never swap in a private
 * address (DNS rebinding).
 * @param addresses - The checked addresses.
 * @returns A lookup for `net.connect`, `http.request`, and the like; it fails
 * rather than fall back to DNS when no checked address fits.
 */
export const pinnedLookup = (addresses: readonly string[]): LookupFunction => {
  const entries = addresses.map((address) => ({
    address,
    family: isIP(address),
  }));

  return (_hostname, options, callback) => {
    const family =
      options.family === "IPv4"
        ? 4
        : options.family === "IPv6"
          ? 6
          : options.family;
    const matching =
      family === 4 || family === 6
        ? entries.filter((entry) => entry.family === family)
        : entries;
    const first = matching[0];

    if (!first) callback(new Error("No checked address"), "", 4);
    else if (options.all) callback(null, matching);
    else callback(null, first.address, first.family);
  };
};

/** Undo a content encoding, so the size cap counts what the caller reads */
const decode = (body: IncomingMessage, encoding: string): Readable => {
  const done = () => {};

  switch (encoding) {
    case "":
    case "identity":
      return body;
    case "gzip":
    case "x-gzip":
      return pipeline(body, createGunzip(), done);
    case "deflate":
      return pipeline(body, createInflate(), done);
    case "br":
      return pipeline(body, createBrotliDecompress(), done);
    default:
      throw new Error(`Unsupported content encoding: ${encoding}`);
  }
};

const toHeaders = (incoming: IncomingHttpHeaders): Headers => {
  const headers = new Headers();

  for (const [name, value] of Object.entries(incoming)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value])
      headers.append(name, item);
  }

  return headers;
};

/**
 * The default transport: `node:http` and `node:https` (in Node and Bun) with
 * the socket pinned to the checked addresses, the certificate verified
 * against the host name (even where an environment turns verification off),
 * and no connection reuse
 */
export const nodeTransport: Transport = ({
  url,
  addresses,
  method,
  headers,
  body,
  signal,
}) =>
  new Promise((resolve, reject) => {
    const secure = url.protocol === "https:";
    const host = bareHost(url.hostname);

    const request = (secure ? httpsRequest : httpRequest)(
      {
        protocol: url.protocol,
        hostname: host,
        port: url.port || (secure ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method,
        headers: { ...headers, host: url.host },
        agent: false,
        ...(addresses ? { lookup: pinnedLookup(addresses) } : {}),
        ...(secure
          ? {
              rejectUnauthorized: true,
              // verify the certificate against the name, not the address
              ...(isIP(host) ? {} : { servername: host }),
            }
          : {}),
      },
      (response) => {
        try {
          resolve({
            status: response.statusCode ?? 0,
            headers: toHeaders(response.headers),
            body: decode(
              response,
              String(response.headers["content-encoding"] ?? "")
                .trim()
                .toLowerCase(),
            ),
            close: () => request.destroy(),
          });
        } catch (err) {
          request.destroy();
          reject(err);
        }
      },
    );

    signal.addEventListener("abort", () => request.destroy(), { once: true });
    request.on("error", reject);
    request.end(body);
  });
