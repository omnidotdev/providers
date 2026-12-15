import { isIP } from "node:net";

import { isLocalHostname, isPublicAddress } from "./addresses";
import { SafeFetchError } from "./errors";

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
export const bareHost = (hostname: string): string =>
  hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();

/** Whether the operator trusts a URL's host */
export const isTrustedHost = (
  url: URL,
  trustedHosts: readonly string[] | undefined,
): boolean => {
  if (!trustedHosts?.length) return false;

  const host = bareHost(url.hostname);
  return trustedHosts.some((trusted) => bareHost(trusted) === host);
};

const STANDARD_PORTS: Record<string, number> = { "https:": 443, "http:": 80 };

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
export const checkUrl = (raw: string | URL, policy: UrlPolicy = {}): URL => {
  const requireHttps = policy.requireHttps ?? true;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("invalid_url", "Enter a valid URL");
  }

  const web = url.protocol === "https:" || url.protocol === "http:";
  const trusted = web && isTrustedHost(url, policy.trustedHosts);

  if (!web || (requireHttps && url.protocol !== "https:" && !trusted))
    throw new SafeFetchError(
      "scheme_not_allowed",
      requireHttps ? "Use an https:// URL" : "Use an http:// or https:// URL",
    );
  if (url.username || url.password)
    throw new SafeFetchError(
      "credentials_in_url",
      "Remove the user name and password from the URL",
    );
  // the serialized URL keeps an empty `?` or `#`, which `search` and `hash` drop
  if (policy.allowQuery === false && /[?#]/.test(url.href))
    throw new SafeFetchError(
      "query_not_allowed",
      "Remove the ?query and #fragment from the URL",
    );

  // a trusted host is on the operator's own network, at any port
  if (trusted) return url;

  const { allowedPorts } = policy;
  if (
    url.port &&
    allowedPorts !== "any" &&
    !allowedPorts?.includes(Number(url.port))
  )
    throw new SafeFetchError(
      "port_not_allowed",
      `Use the standard ${url.protocol.slice(0, -1)} port (${STANDARD_PORTS[url.protocol]})`,
    );

  const host = bareHost(url.hostname);
  const unreachable = "This address is not reachable";

  if (isIP(host)) {
    if (!policy.allowIpLiterals)
      throw new SafeFetchError("blocked_host", unreachable);
    if (!isPublicAddress(host))
      throw new SafeFetchError("blocked_address", unreachable);
    return url;
  }

  if (isLocalHostname(host))
    throw new SafeFetchError("blocked_host", unreachable);

  return url;
};
