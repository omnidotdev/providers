import { isIPv4, isIPv6 } from "node:net";

/**
 * Address and host name checks that keep a user-supplied URL pointed at the
 * public internet: never private or loopback networks, link-local (where cloud
 * metadata lives), carrier-grade NAT, or any other special-purpose range, in
 * IPv4 or IPv6, including IPv4 carried inside IPv6
 */

/** IPv4 ranges that are never a public server, as [network, prefix length] */
const BLOCKED_V4: readonly [string, number][] = [
  ["0.0.0.0", 8], // this network
  ["10.0.0.0", 8], // private (cluster pod and service ranges live here)
  ["100.64.0.0", 10], // carrier-grade NAT (some clouds put metadata here)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, including the 169.254.169.254 metadata service
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // retired 6to4 relays
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
  ["168.63.129.16", 32], // a cloud host's internal platform endpoint
];

const v4ToNumber = (address: string): number =>
  address.split(".").reduce((value, octet) => value * 256 + Number(octet), 0);

const BLOCKED_V4_RANGES = BLOCKED_V4.map(([network, prefix]) => {
  const start = v4ToNumber(network);
  return { start, end: start + 2 ** (32 - prefix) - 1 };
});

const isPublicV4 = (value: number): boolean =>
  !BLOCKED_V4_RANGES.some(({ start, end }) => value >= start && value <= end);

/** Expand an IPv6 address into its eight 16-bit groups, or null */
const v6Groups = (address: string): number[] | null => {
  if (!isIPv6(address)) return null;

  // an embedded dotted IPv4 tail (::ffff:10.0.0.1) becomes the last two groups
  let text = address.toLowerCase();
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (dotted) {
    const value = v4ToNumber(dotted);
    const high = Math.floor(value / 0x10000).toString(16);
    const low = (value % 0x10000).toString(16);
    text = `${text.slice(0, -dotted.length)}${high}:${low}`;
  }

  const [head = "", tail, extra] = text.split("::");
  if (extra !== undefined) return null;

  const parse = (part: string) =>
    part ? part.split(":").map((group) => Number.parseInt(group, 16)) : [];
  const front = parse(head);
  const back = parse(tail ?? "");
  const missing = 8 - front.length - back.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;

  const groups = [...front, ...new Array<number>(missing).fill(0), ...back];
  return groups.every(
    (group) => Number.isInteger(group) && group >= 0 && group <= 0xffff,
  )
    ? groups
    : null;
};

const isPublicV6 = (groups: number[]): boolean => {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] =
    groups;
  const embeddedV4 = g6 * 0x10000 + g7;

  // IPv4-mapped (::ffff:a.b.c.d): the stack connects to the IPv4 address
  // itself, so judge that address
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff)
    return isPublicV4(embeddedV4);
  // NAT64 well-known prefix (64:ff9b::/96): the gateway connects to exactly
  // the embedded IPv4 address, so judge that address
  if (
    g0 === 0x64 &&
    g1 === 0xff9b &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0
  )
    return isPublicV4(embeddedV4);

  // only global unicast (2000::/3) can be a public server; this refuses
  // unspecified, loopback, IPv4-compatible, NAT64 local-use, discard,
  // unique-local, link-local, site-local, and multicast
  if ((g0 & 0xe000) !== 0x2000) return false;
  // IETF protocol assignments 2001::/23, including Teredo (2001::/32), which
  // tunnels to an obscured IPv4 address
  if (g0 === 0x2001 && g1 < 0x0200) return false;
  // documentation 2001:db8::/32 and 3fff::/20
  if (g0 === 0x2001 && g1 === 0x0db8) return false;
  if (g0 === 0x3fff && g1 < 0x1000) return false;
  // 6to4 (2002::/16) reaches an IPv4 address through relays nobody vouches for
  if (g0 === 0x2002) return false;

  return true;
};

/**
 * Whether an address is a public, globally routable one a server may call for
 * a user-supplied URL.
 * @param address - An IPv4 or IPv6 address, without URL brackets.
 * @returns False for anything private, special-purpose, carrying a zone id,
 * or not an address at all.
 */
export const isPublicAddress = (address: string): boolean => {
  // a zone id (fe80::1%eth0) only ever names a local interface
  if (address.includes("%")) return false;
  if (isIPv4(address)) return isPublicV4(v4ToNumber(address));

  const groups = v6Groups(address);
  return groups ? isPublicV6(groups) : false;
};

/**
 * Top-level labels that only resolve inside a private network. `default`
 * catches `kubernetes.default`, which the cluster resolves through its search
 * domains
 */
const PRIVATE_TLDS = new Set([
  "arpa",
  "corp",
  "default",
  "home",
  "internal",
  "intranet",
  "invalid",
  "lan",
  "local",
  "localdomain",
  "localhost",
  "private",
  "svc",
]);

/** Names under a public top-level label that only mean a cloud's metadata service */
const METADATA_NAMES = ["metadata.goog"];

/**
 * Whether a host name can only mean something inside a private network: a
 * single label (`localhost`, a cluster service), a private top-level label
 * (`.local`, `.cluster.local`, `.internal`, `.svc`, `.home.arpa`, ...), or a
 * cloud metadata name. Pass a lowercase name without a trailing dot. A name
 * that passes still has to resolve to public addresses
 */
export const isLocalHostname = (host: string): boolean => {
  if (!host.includes(".")) return true;
  if (METADATA_NAMES.some((name) => host === name || host.endsWith(`.${name}`)))
    return true;

  return PRIVATE_TLDS.has(host.slice(host.lastIndexOf(".") + 1));
};
