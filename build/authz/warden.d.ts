import type { AuthzProvider, AuthzTuple, GrantShareInput, GrantShareResult, ListSharesResult, PermissionCheck, PermissionCheckResult, RevokeShareInput, RevokeShareResult, ShareTarget, TupleSyncResult } from "./interface";
import type { WardenRelation, WardenResourceType } from "./relations";
type WardenAuthzProviderConfig = {
    /** Warden PDP API URL */
    apiUrl?: string;
    /** Service key for service-to-service auth */
    serviceKey?: string;
    /**
     * @deprecated No longer used. Tuple writes go directly to the Warden PDP,
     * which confirms application; a Vortex webhook 200 did not, so it could
     * silently drop tuples. Accepted for backwards compatibility and ignored.
     */
    vortexUrl?: string;
    /** @deprecated No longer used. See {@link vortexUrl}. */
    vortexWebhookSecret?: string;
    /** @deprecated No longer used. See {@link vortexUrl}. */
    source?: string;
    /** Permission cache TTL in milliseconds */
    cacheTtlMs?: number;
    /** Circuit breaker failure threshold */
    circuitBreakerThreshold?: number;
    /** Circuit breaker cooldown in milliseconds */
    circuitBreakerCooldownMs?: number;
};
/**
 * Warden authorization provider.
 * Uses OpenFGA-compatible API for permission checks.
 *
 * Features:
 * - Two-layer caching (request-scoped + TTL cache)
 * - Circuit breaker (fail-closed for security)
 * - Direct, confirmed tuple writes/deletes to the PDP
 * - Batch permission checks
 * - List objects ("Shared with you") and per-resource share helpers
 * - Current time sent with every check, so expiring grants evaluate
 * - Structured JSON logging
 */
declare class WardenAuthzProvider implements AuthzProvider {
    private readonly config;
    private readonly circuitBreaker;
    private readonly permissionCache;
    constructor(config: WardenAuthzProviderConfig & {
        apiUrl: string;
    });
    checkPermission<T extends WardenResourceType>(userId: string, resourceType: T, resourceId: string, permission: WardenRelation<T>, requestCache?: Map<string, boolean>): Promise<boolean>;
    checkPermissionsBatch(checks: PermissionCheck[], requestCache?: Map<string, boolean>): Promise<PermissionCheckResult[]>;
    listObjects<T extends WardenResourceType>(userId: string, resourceType: T, permission: WardenRelation<T>, accessToken?: string): Promise<string[]>;
    grantShare(input: GrantShareInput): Promise<GrantShareResult>;
    revokeShare(input: RevokeShareInput): Promise<RevokeShareResult>;
    listShares(input: ShareTarget): Promise<ListSharesResult>;
    writeTuples(tuples: AuthzTuple[], accessToken?: string): Promise<TupleSyncResult>;
    deleteTuples(tuples: AuthzTuple[], accessToken?: string): Promise<TupleSyncResult>;
    invalidateCache(pattern: string): void;
    clearCache(): void;
    healthCheck(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    close(): Promise<void>;
    private authHeaders;
    /**
     * Drop the cached answers for one person on one resource after their grant
     * changed. Other instances keep theirs until the cache TTL ends
     */
    private invalidateResourceFor;
    /**
     * How a share call names the signed-in user, so Warden checks their admin
     * role: the service key plus the user the product verified, or the user's
     * own token. Never the service key alone, which would skip that check
     */
    private shareAuth;
    /**
     * Call a share route as the signed-in user (see `shareAuth`). A GET sends
     * the object as a query parameter, the others send it in the body with
     * `fields`
     */
    private shareRequest;
    private syncDirect;
}
export type { WardenAuthzProviderConfig };
export { WardenAuthzProvider };
