/**
 * What a user-supplied URL may look like. The defaults are the strict ones:
 * https on the standard port, a domain name (never an IP literal), and no
 * operator-trusted hosts
 */
export interface UrlPolicy {
    /** Refuse anything but https (default true). When false, http is allowed too */
    requireHttps?: boolean;
    /**
     * Ports allowed besides the scheme's standard one (443 for https, 80 for
     * http), or `"any"`. Default none, so a URL cannot probe other services on
     * a public host
     */
    allowedPorts?: readonly number[] | "any";
    /**
     * Allow a `?query` and `#fragment` (default true). Set false where the URL
     * is stored or shown in the clear, so a pasted key never ends up in it (an
     * empty `?` or `#` is refused too)
     */
    allowQuery?: boolean;
    /**
     * Allow a URL whose host is an IP address, as long as that address is
     * public (default false: a user-supplied URL names a domain)
     */
    allowIpLiterals?: boolean;
    /**
     * Host names the operator trusts on its own network, for a self-hosted
     * deployment reading services beside it. A trusted host skips the host
     * name, address, port, and https checks and is resolved by the system
     * resolver (search domains included); the credential and query rules, the
     * redirect limit, the deadline, and the size cap still apply. Only an
     * operator may set this list, never an end user. Default none
     */
    trustedHosts?: readonly string[];
}
/** A URL host without IPv6 brackets or a trailing root dot */
export declare const bareHost: (hostname: string) => string;
/** Whether the operator trusts a URL's host */
export declare const isTrustedHost: (url: URL, trustedHosts: readonly string[] | undefined) => boolean;
/**
 * Check a user-supplied URL before anything is resolved or sent. Host names
 * are only screened here: `safeFetch` also resolves them and requires every
 * address to be public, and a caller that only validates (something else
 * fetches the URL later) must follow with `assertPublicHost`, since a name
 * like `api.namespace` passes the screen yet reaches the cluster through
 * search domains.
 * @param raw - The URL as entered, or a parsed URL.
 * @param policy - What the URL may look like (strict by default).
 * @returns The parsed URL.
 * @throws SafeFetchError naming what to fix, with a message safe to show.
 */
export declare const checkUrl: (raw: string | URL, policy?: UrlPolicy) => URL;
