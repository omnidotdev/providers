/** Resolve a host name to every address it answers with */
export type Resolver = (hostname: string) => Promise<readonly string[]>;
/** Options for {@link assertPublicHost} */
export interface HostCheckOptions {
    /** Name resolution (default: system DNS, the name made absolute) */
    resolve?: Resolver;
}
/**
 * Resolve without the system's search domains: the trailing dot makes the
 * name absolute, so `name.namespace` never turns into a cluster service
 */
export declare const resolveWithDns: Resolver;
/**
 * Check that a host is somewhere on the public internet, for a caller that
 * validates a URL now and lets something else fetch it (a renderer, a
 * browser) or that opens its own connection. A host name is screened, then
 * resolved (as an absolute name, never through search domains), and every
 * answer must be a public address that is not this machine's own; an IP
 * literal is judged as it is. To connect, use the returned addresses (for
 * example with `pinnedLookup`) rather than resolving again, so a second DNS
 * answer cannot swap in a private address.
 * @param host - A host name or IP literal (brackets and a trailing dot are
 * fine), or a URL whose host to check.
 * @param options - An injectable resolver.
 * @returns The checked addresses, IPv4 first (a cluster without IPv6 routes
 * cannot reach a v6 answer).
 * @throws SafeFetchError with code `blocked_host`, `dns_failed`, or
 * `blocked_address`, and a message safe to show.
 */
export declare const assertPublicHost: (host: string | URL, { resolve }?: HostCheckOptions) => Promise<string[]>;
