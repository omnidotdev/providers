/**
 * Request-identity extraction for rate limiting and abuse keying.
 *
 * Framework-agnostic: works with any headers-like object exposing a
 * case-insensitive `get` (the Web `Headers` interface, Elysia, etc.). The host
 * passes the socket address separately when it has one.
 */

import { isIP } from "node:net";

/** A headers-like object exposing a case-insensitive `get`. */
export interface HeadersLike {
  get(name: string): string | null;
}

/**
 * Trusted proxy hops assumed when a caller does not say: one, the Fractal edge
 * (Caddy), which replaces `x-forwarded-for` with the single client address it
 * saw before dialing the backend, so the right-most entry is the client.
 */
export const DEFAULT_TRUSTED_PROXY_HOPS = 1;

/** Inputs for deriving a stable client identity from a request. */
export interface IdentitySource {
  /** Request headers (Web `Headers` or any case-insensitive `get`). */
  headers: HeadersLike;
  /** Socket peer address, when the host framework can supply one. */
  socketIp?: string | null;
  /**
   * Whether to trust `x-forwarded-for` at all. Defaults to `true` to match the
   * fleet's proxied deployments. Set `false` for a service exposed directly to
   * the internet: only the socket address is used and `trustedProxyHops` is
   * ignored.
   */
  trustProxy?: boolean;
  /**
   * Number of trusted reverse proxies in front of the service that each append
   * the peer address they saw to `x-forwarded-for` (e.g. `1` for the Fractal
   * gateway, `2` for a CDN that appends in front of it). Defaults to
   * {@link DEFAULT_TRUSTED_PROXY_HOPS}.
   *
   * The client IP is the entry `trustedProxyHops` positions from the right end.
   * Entries further left were supplied by the client and are never used, so
   * rotating them cannot mint fresh rate-limit buckets. `x-real-ip` is never
   * read (a proxy that only appends to `x-forwarded-for` passes a client-sent
   * `x-real-ip` through untouched). With no `x-forwarded-for`, or `0`, the
   * socket address is used.
   */
  trustedProxyHops?: number;
}

/** Inputs for {@link identityKey}: a request source plus the verified caller. */
export interface IdentityKeySource extends IdentitySource {
  /**
   * Subject of the caller's VERIFIED identity (e.g. the `sub` of a JWT whose
   * signature the auth layer checked, or a session's user id). Never pass a
   * value decoded from an unverified token: a forged token would get a fresh
   * bucket per made-up subject. Pass `null` for anonymous requests, which key
   * on the client IP. Required, so a caller upgrading from the version that
   * read the Bearer token fails to compile instead of silently losing
   * per-user keying.
   */
  verifiedSubject: string | null;
}

/** Non-empty, trimmed entries of a comma-separated header, in order. */
const csvEntries = (value: string | null): string[] =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

/**
 * Client IP from `x-forwarded-for` given a count of trusted appending proxies.
 *
 * Each trusted proxy appends the address of the peer it received the request
 * from, so the last `hops` entries were written by trusted infrastructure and
 * the left-most of those is the address the outermost trusted proxy saw: the
 * real client. When the chain is shorter than `hops` (the request skipped some
 * proxies), every entry is proxy-written and the left-most one is used
 */
const rightmostUntrusted = (
  value: string | null,
  hops: number,
): string | undefined => {
  const entries = csvEntries(value);
  if (entries.length === 0) return undefined;

  return entries[Math.max(0, entries.length - hops)];
};

/** Normalize a hop count: anything but a positive integer means no proxies */
const normalizeHops = (hops: number): number =>
  Number.isInteger(hops) && hops > 0 ? hops : 0;

/**
 * Resolve the client IP, falling back to the socket address, then `"unknown"`.
 *
 * - `trustProxy: false`: socket address only
 * - otherwise: the `x-forwarded-for` entry `trustedProxyHops` positions from
 *   the right (default {@link DEFAULT_TRUSTED_PROXY_HOPS}), then the socket
 *   address. Client-written entries further left are never read
 *
 * Returns the full address. Rate-limit keys should go through
 * {@link clientIpKey}, which buckets an IPv6 client by its /64.
 */
export const clientIp = ({
  headers,
  socketIp,
  trustProxy = true,
  trustedProxyHops = DEFAULT_TRUSTED_PROXY_HOPS,
}: IdentitySource): string => {
  const hops = trustProxy ? normalizeHops(trustedProxyHops) : 0;
  if (hops > 0) {
    const forwarded = rightmostUntrusted(headers.get("x-forwarded-for"), hops);
    if (forwarded) return forwarded;
  }

  const socket = socketIp?.trim();
  if (socket) return socket;

  return "unknown";
};

/** The eight 16-bit groups of an IPv6 address, or null when it is not one */
const ipv6Groups = (ip: string): number[] | null => {
  if (isIP(ip) !== 6) return null;

  let text = ip;
  // An IPv4 tail ("::ffff:192.0.2.1") is two more groups
  const tail = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [a = 0, b = 0, c = 0, d = 0] = tail.slice(1).map(Number);
    text = `${text.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const [head = "", rest] = text.split("::");
  const front = head ? head.split(":") : [];
  const back = rest ? rest.split(":") : [];
  const zeros =
    rest === undefined ? [] : Array(8 - front.length - back.length).fill("0");
  return [...front, ...zeros, ...back].map((group) =>
    Number.parseInt(group, 16),
  );
};

/**
 * The unit an address is rate-limited as. One IPv6 subscriber is usually
 * handed a whole /64, so keying each address apart would give one client
 * endless fresh buckets: an IPv6 address counts as its /64
 * (`2001:db8:abcd:12::/64`). An IPv4 address written as IPv6
 * (`::ffff:192.0.2.1`) counts as the IPv4 address, a zone id (`%eth0`) is
 * dropped, and anything else is returned as written.
 */
export const rateLimitAddress = (ip: string): string => {
  const address = ip.replace(/%.*$/, "");
  const groups = ipv6Groups(address);
  if (!groups) return ip;

  const mapped = groups.slice(0, 6).join(",") === "0,0,0,0,0,65535";
  if (mapped) {
    const [high = 0, low = 0] = groups.slice(6);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }

  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::/64`;
};

/**
 * Bucket key for the client IP, prefixed `ip:`. An IPv6 client counts as its
 * /64 (see {@link rateLimitAddress}).
 */
export const clientIpKey = (source: IdentitySource): string =>
  `ip:${rateLimitAddress(clientIp(source))}`;

/**
 * Stable per-identity bucket key.
 *
 * A request with a verified caller keys on that subject (`user:<subject>`).
 * Everything else falls back to the client IP key (`ip:<addr>`). Headers are
 * never decoded for an identity: the caller passes the subject its auth layer
 * verified, so a forged token cannot mint fresh buckets.
 */
export const identityKey = ({
  verifiedSubject,
  ...source
}: IdentityKeySource): string => {
  const subject = verifiedSubject?.trim();
  if (subject) return `user:${subject}`;

  return clientIpKey(source);
};
