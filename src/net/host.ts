import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";

import { isLocalHostname, isPublicAddress } from "./addresses";
import { SafeFetchError } from "./errors";
import { bareHost } from "./url";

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
export const resolveWithDns: Resolver = async (hostname) =>
  (await lookup(`${hostname}.`, { all: true })).map(({ address }) => address);

let ownAddresses: Set<string> | null = null;

/**
 * Whether an address belongs to this machine (the pod's own interfaces). A
 * request to one reaches the server's own listeners, whatever its range
 */
const isOwnAddress = (address: string): boolean => {
  ownAddresses ??= new Set(
    Object.values(networkInterfaces())
      .flat()
      .map((entry) => entry?.address.split("%")[0])
      .filter((entry): entry is string => !!entry),
  );

  return ownAddresses.has(address);
};

const UNREACHABLE = "This address is not reachable";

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
export const assertPublicHost = async (
  host: string | URL,
  { resolve = resolveWithDns }: HostCheckOptions = {},
): Promise<string[]> => {
  const name = bareHost(typeof host === "string" ? host : host.hostname);

  let addresses: readonly string[];
  if (isIP(name)) addresses = [name];
  else {
    if (isLocalHostname(name))
      throw new SafeFetchError("blocked_host", UNREACHABLE);

    try {
      addresses = await resolve(name);
    } catch (err) {
      throw new SafeFetchError(
        "dns_failed",
        "The host name could not be resolved",
        { cause: err },
      );
    }
  }

  if (addresses.length === 0)
    throw new SafeFetchError(
      "dns_failed",
      "The host name could not be resolved",
    );
  // one private answer among public ones is enough to refuse the host
  if (
    !addresses.every(
      (address) => isPublicAddress(address) && !isOwnAddress(address),
    )
  )
    throw new SafeFetchError("blocked_address", UNREACHABLE);

  return [
    ...addresses.filter((address) => isIP(address) === 4),
    ...addresses.filter((address) => isIP(address) === 6),
  ];
};
