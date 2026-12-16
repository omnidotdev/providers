import type { AuthzProvider, AuthzTuple, GrantShareInput, GrantShareResult, ListSharesResult, PermissionCheck, PermissionCheckResult, RevokeShareInput, RevokeShareResult, ShareTarget, TupleSyncResult } from "./interface";
import type { WardenRelation, WardenResourceType } from "./relations";
/**
 * Fail-closed authorization provider, used when Warden is not configured.
 * Denies every permission check, fails every tuple write and share call, and
 * never reads a request cache, so it can never grant access
 */
declare class DenyAllAuthzProvider implements AuthzProvider {
    checkPermission<T extends WardenResourceType>(_userId: string, _resourceType: T, _resourceId: string, _permission: WardenRelation<T>, _requestCache?: Map<string, boolean>): Promise<boolean>;
    checkPermissionsBatch(checks: PermissionCheck[], _requestCache?: Map<string, boolean>): Promise<PermissionCheckResult[]>;
    /**
     * Throws, matching the interface contract for an authz system that cannot
     * answer, so a caller never shows an empty list as complete
     */
    listObjects<T extends WardenResourceType>(_userId: string, _resourceType: T, _permission: WardenRelation<T>, _accessToken?: string): Promise<string[]>;
    grantShare(_input: GrantShareInput): Promise<GrantShareResult>;
    revokeShare(_input: RevokeShareInput): Promise<RevokeShareResult>;
    listShares(_input: ShareTarget): Promise<ListSharesResult>;
    writeTuples(_tuples: AuthzTuple[], _accessToken?: string): Promise<TupleSyncResult>;
    deleteTuples(_tuples: AuthzTuple[], _accessToken?: string): Promise<TupleSyncResult>;
    invalidateCache(_pattern: string): void;
    clearCache(): void;
    healthCheck(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    close(): Promise<void>;
}
export { DenyAllAuthzProvider };
