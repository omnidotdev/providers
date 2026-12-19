/**
 * Request-identity extraction for rate limiting and abuse keying.
 *
 * Framework-agnostic: works with any headers-like object exposing a
 * case-insensitive `get` (the Web `Headers` interface, Elysia, etc.). The host
 * passes the socket address separately when it has one.
 */
/** A headers-like object exposing a case-insensitive `get`. */
export interface HeadersLike {
    get(name: string): string | null;
}
/**
 * Trusted proxy hops assumed when a caller does not say: one, the Fractal edge
 * (Caddy), which replaces `x-forwarded-for` with the single client address it
 * saw before dialing the backend, so the right-most entry is the client.
 */
export declare const DEFAULT_TRUSTED_PROXY_HOPS = 1;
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
export declare const clientIp: ({ headers, socketIp, trustProxy, trustedProxyHops, }: IdentitySource) => string;
/**
 * The unit an address is rate-limited as. One IPv6 subscriber is usually
 * handed a whole /64, so keying each address apart would give one client
 * endless fresh buckets: an IPv6 address counts as its /64
 * (`2001:db8:abcd:12::/64`). An IPv4 address written as IPv6
 * (`::ffff:192.0.2.1`) counts as the IPv4 address, a zone id (`%eth0`) is
 * dropped, and anything else is returned as written.
 */
export declare const rateLimitAddress: (ip: string) => string;
/**
 * Bucket key for the client IP, prefixed `ip:`. An IPv6 client counts as its
 * /64 (see {@link rateLimitAddress}).
 */
export declare const clientIpKey: (source: IdentitySource) => string;
/**
 * Stable per-identity bucket key.
 *
 * A request with a verified caller keys on that subject (`user:<subject>`).
 * Everything else falls back to the client IP key (`ip:<addr>`). Headers are
 * never decoded for an identity: the caller passes the subject its auth layer
 * verified, so a forged token cannot mint fresh buckets.
 */
export declare const identityKey: ({ verifiedSubject, ...source }: IdentityKeySource) => string;
