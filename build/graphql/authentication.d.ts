import { QueryClient } from "@tanstack/query-core";
import type { OrganizationClaim, UserInfoClaims } from "../auth/types";
/** Authentication error with a machine-readable code */
declare class AuthenticationError extends Error {
    readonly code: string;
    constructor(message: string, code: string);
}
/**
 * Validate token claims (expiry, issued-at, issuer).
 * @param claims - Verified JWT claims
 * @param config - Optional validation config
 */
declare const validateClaims: (claims: UserInfoClaims, config?: {
    expectedIssuer?: string;
}) => void;
/**
 * Check if a GraphQL query is an introspection query.
 * Introspection queries contain `__schema` or `IntrospectionQuery`.
 */
declare const isIntrospectionQuery: (query: string | undefined) => boolean;
/**
 * Extract a bearer token from an Authorization header value.
 * @param header - Raw Authorization header value
 * @returns Token string or undefined
 */
declare const extractBearerToken: (header: string | null) => string | undefined;
/**
 * Create a QueryClient configured for auth caching: a token's userinfo claims
 * are reused for at most 30 seconds, with no retry.
 *
 * Read through it with `fetchQuery`, which refetches once the claims are
 * stale, so a token the identity provider revokes (sign-out) or expires stops
 * resolving within that window. Never `ensureQueryData`: it returns cached data
 * however stale, and on a server (no `window`) the query cache never garbage
 * collects by default, so the claims would be served until the process
 * restarts. `gcTime` (5 minutes) bounds memory, keeps an entry fetched for
 * this request readable by `createGetOrganizationClaimsFromCache` afterwards,
 * and keeps a token's last verified claims for the access token verifier's
 * outage grace
 */
declare const createAuthQueryClient: () => QueryClient;
/**
 * Create a function that extracts organization claims from
 * cached userinfo for a given access token.
 * @param queryClient - QueryClient instance used by the auth plugin
 */
declare const createGetOrganizationClaimsFromCache: (queryClient: QueryClient) => ((accessToken: string) => OrganizationClaim[]);
export { AuthenticationError, createAuthQueryClient, createGetOrganizationClaimsFromCache, extractBearerToken, isIntrospectionQuery, validateClaims, };
