/**
 * Server-only fetching of user-supplied URLs without server-side request
 * forgery: strict URL policy, public addresses only, the socket pinned to the
 * checked addresses (no DNS rebinding), redirects checked hop by hop, one
 * deadline, and a body cap. `checkUrl` and `assertPublicHost` serve callers
 * that only validate a URL and let something else fetch it. Errors carry a
 * typed code and a message safe to show end users
 */
export { isPublicAddress } from "./addresses";
export { SafeFetchError } from "./errors";
export { assertPublicHost } from "./host";
export { safeFetch } from "./safeFetch";
export { pinnedLookup } from "./transport";
export { checkUrl } from "./url";

export type { SafeFetchErrorCode } from "./errors";
export type { HostCheckOptions, Resolver } from "./host";
export type { SafeFetchOptions, SafeFetchResponse } from "./safeFetch";
export type {
  Transport,
  TransportRequest,
  TransportResponse,
} from "./transport";
export type { UrlPolicy } from "./url";
