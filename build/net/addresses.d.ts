/**
 * Whether an address is a public, globally routable one a server may call for
 * a user-supplied URL.
 * @param address - An IPv4 or IPv6 address, without URL brackets.
 * @returns False for anything private, special-purpose, carrying a zone id,
 * or not an address at all.
 */
export declare const isPublicAddress: (address: string) => boolean;
/**
 * Whether a host name can only mean something inside a private network: a
 * single label (`localhost`, a cluster service), a private top-level label
 * (`.local`, `.cluster.local`, `.internal`, `.svc`, `.home.arpa`, ...), or a
 * cloud metadata name. Pass a lowercase name without a trailing dot. A name
 * that passes still has to resolve to public addresses
 */
export declare const isLocalHostname: (host: string) => boolean;
