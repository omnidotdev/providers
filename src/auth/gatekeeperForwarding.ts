/**
 * Pass the end user's IP on to Gatekeeper from an app's server, so
 * Gatekeeper's per-IP limits (sign-in, "Confirm it's you", its global
 * limiter) count each user instead of the app's one server address.
 * Gatekeeper believes the IP only with the credentials of a confidential,
 * first-party OAuth client, so they must never leave the server
 */

/** The end user's IP, as the app's server saw it */
export const GATEKEEPER_CLIENT_IP_HEADER = "x-gatekeeper-client-ip";

/** The app's OAuth client credentials, `Basic base64(client_id:secret)` */
export const GATEKEEPER_FORWARDER_HEADER = "x-gatekeeper-forwarder";

/** What an app needs to vouch for its users' IPs */
export interface GatekeeperForwarder {
  /** The app's OAuth client id */
  clientId: string;
  /** The app's OAuth client secret (server-side only) */
  clientSecret: string;
  /**
   * The current request's end-user IP, read per call (e.g. the
   * `cf-connecting-ip` a trusted edge set). Undefined when there is none
   */
  clientIp: () => string | null | undefined;
}

/**
 * Headers carrying the end user's IP to Gatekeeper, or none without a
 * forwarder, an IP or credentials
 * @param forwarder - The app's credentials and the current client IP
 */
export const gatekeeperForwardingHeaders = (
  forwarder: GatekeeperForwarder | undefined,
): Record<string, string> => {
  if (!forwarder?.clientId || !forwarder.clientSecret) return {};
  let clientIp: string | undefined;
  try {
    clientIp = forwarder.clientIp()?.trim() || undefined;
  } catch {
    return {};
  }
  if (!clientIp) return {};

  return {
    [GATEKEEPER_CLIENT_IP_HEADER]: clientIp,
    [GATEKEEPER_FORWARDER_HEADER]: `Basic ${btoa(
      `${forwarder.clientId}:${forwarder.clientSecret}`,
    )}`,
  };
};
