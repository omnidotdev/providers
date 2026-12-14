import type { WardenRelation, WardenResourceType, WardenShareRelation, WardenShareableType } from "./relations";
/**
 * Authorization tuple for relationship-based access control.
 */
type AuthzTuple = {
    user: string;
    relation: string;
    object: string;
};
/**
 * Result of a tuple write/delete operation.
 */
type TupleSyncResult = {
    success: true;
} | {
    success: false;
    error: string;
};
/**
 * Permission check request for batch operations.
 *
 * A distributive union over resource types: each member pairs a `resourceType`
 * with the `permission` relations valid for that type, so an invalid pairing
 * (e.g. `viewer` on `organization`) fails to type-check.
 */
type PermissionCheck = {
    [T in WardenResourceType]: {
        userId: string;
        resourceType: T;
        resourceId: string;
        permission: WardenRelation<T>;
    };
}[WardenResourceType];
/**
 * Permission check result from batch operations.
 */
type PermissionCheckResult = PermissionCheck & {
    allowed: boolean;
};
/**
 * The resource a share call acts on, and the signed-in user acting. Warden
 * checks that this user is `admin` on the resource either way: name the user
 * the product has already verified (`actingUserId`, sent with the provider's
 * service key), or forward a token Warden itself accepts (`accessToken`). A
 * token minted for the product's own API is not one Warden accepts, so a
 * product with a service key names the user
 */
type ShareTarget = {
    resourceType: WardenShareableType;
    resourceId: string;
} & ({
    /** The signed-in user's id (their Gatekeeper `sub`) */
    actingUserId: string;
    accessToken?: never;
} | {
    /** A Gatekeeper access token Warden accepts, for the signed-in user */
    accessToken: string;
    actingUserId?: never;
});
/** One person's direct grant on a shared resource */
type ShareGrant = {
    userId: string;
    relation: WardenShareRelation;
    /** When the grant stops applying (ISO 8601), or null when it never does */
    expiresAt: string | null;
};
/**
 * A share call Warden refused or could not answer. `status` is set when Warden
 * answered (403: the user is not an admin of the resource; 400 or 422: the
 * request was invalid) and absent when it was unreachable
 */
type ShareFailure = {
    success: false;
    status?: number;
    error: string;
};
type GrantShareInput = ShareTarget & {
    /** The person to share with (their Gatekeeper user id) */
    userId: string;
    relation: WardenShareRelation;
    /** When the grant ends; omit or null for a grant that never ends */
    expiresAt?: Date | string | null;
};
type RevokeShareInput = ShareTarget & {
    userId: string;
    /** Remove only this role; omit to remove every direct role the user holds */
    relation?: WardenShareRelation;
};
type GrantShareResult = {
    success: true;
    grant: ShareGrant;
} | ShareFailure;
type RevokeShareResult = {
    success: true;
    revoked: number;
} | ShareFailure;
type ListSharesResult = {
    success: true;
    grants: ShareGrant[];
} | ShareFailure;
/**
 * Authorization provider interface.
 * Implementations check if a user has permission on a resource.
 */
interface AuthzProvider {
    /**
     * Check if a user has permission on a resource.
     * @param userId - The user ID
     * @param resourceType - The type of resource (e.g., "organization", "project")
     * @param resourceId - The resource ID
     * @param permission - The relation to check, constrained to the relations
     *   valid for `resourceType` in Warden's model (e.g. "admin" on "organization")
     * @param requestCache - Optional request-scoped cache to avoid N+1
     * @returns true if authorized, false otherwise
     */
    checkPermission<T extends WardenResourceType>(userId: string, resourceType: T, resourceId: string, permission: WardenRelation<T>, requestCache?: Map<string, boolean>): Promise<boolean>;
    /**
     * Batch check multiple permissions in a single API call.
     * Reduces N+1 queries when checking permissions on multiple resources.
     */
    checkPermissionsBatch?(checks: PermissionCheck[], requestCache?: Map<string, boolean>): Promise<PermissionCheckResult[]>;
    /**
     * List the ids of the resources of a type a user holds a relation on
     * (directly, through a share, or through their workspace), e.g. to build a
     * "Shared with you" list. Throws when Warden cannot answer, so a caller
     * never shows a partial list as complete. Warden caps the answer at 1000
     * resources by default
     * @param accessToken - The user's token, sent only when the provider has no
     *   service key (a user may only list for itself)
     */
    listObjects?<T extends WardenResourceType>(userId: string, resourceType: T, permission: WardenRelation<T>, accessToken?: string): Promise<string[]>;
    /**
     * Give one person a role on one resource, replacing any direct role or
     * expiry they held on it. Allowed only when the signed-in user is `admin` on
     * the resource
     */
    grantShare?(input: GrantShareInput): Promise<GrantShareResult>;
    /**
     * Take a person's direct role (or every direct role) on a resource away.
     * Workspace access is untouched. Allowed only for an `admin` of the resource
     */
    revokeShare?(input: RevokeShareInput): Promise<RevokeShareResult>;
    /**
     * List the people holding a direct grant on a resource (workspace members
     * who inherit access are not listed). Allowed only for an `admin` of the
     * resource
     */
    listShares?(input: ShareTarget): Promise<ListSharesResult>;
    /**
     * Write authorization tuples to the authz system.
     * Used after mutations to sync state.
     */
    writeTuples?(tuples: AuthzTuple[], accessToken?: string): Promise<TupleSyncResult>;
    /**
     * Delete authorization tuples from the authz system.
     */
    deleteTuples?(tuples: AuthzTuple[], accessToken?: string): Promise<TupleSyncResult>;
    /**
     * Invalidate cached permissions matching a pattern.
     */
    invalidateCache?(pattern: string): void;
    /** Clear all cached permissions */
    clearCache?(): void;
    /** Health check for the provider */
    healthCheck?(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    /** Close the provider connection (if stateful) */
    close?(): Promise<void>;
}
export type { AuthzProvider, AuthzTuple, GrantShareInput, GrantShareResult, ListSharesResult, PermissionCheck, PermissionCheckResult, RevokeShareInput, RevokeShareResult, ShareFailure, ShareGrant, ShareTarget, TupleSyncResult, };
