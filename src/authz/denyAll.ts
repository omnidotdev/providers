import type {
  AuthzProvider,
  AuthzTuple,
  GrantShareInput,
  GrantShareResult,
  ListSharesResult,
  PermissionCheck,
  PermissionCheckResult,
  RevokeShareInput,
  RevokeShareResult,
  ShareTarget,
  TupleSyncResult,
} from "./interface";
import type { WardenRelation, WardenResourceType } from "./relations";

const NOT_CONFIGURED = "Authorization is not configured";

/**
 * Fail-closed authorization provider, used when Warden is not configured.
 * Denies every permission check, fails every tuple write and share call, and
 * never reads a request cache, so it can never grant access
 */
class DenyAllAuthzProvider implements AuthzProvider {
  async checkPermission<T extends WardenResourceType>(
    _userId: string,
    _resourceType: T,
    _resourceId: string,
    _permission: WardenRelation<T>,
    _requestCache?: Map<string, boolean>,
  ): Promise<boolean> {
    return false;
  }

  async checkPermissionsBatch(
    checks: PermissionCheck[],
    _requestCache?: Map<string, boolean>,
  ): Promise<PermissionCheckResult[]> {
    return checks.map((check) => ({ ...check, allowed: false }));
  }

  /**
   * Throws, matching the interface contract for an authz system that cannot
   * answer, so a caller never shows an empty list as complete
   */
  async listObjects<T extends WardenResourceType>(
    _userId: string,
    _resourceType: T,
    _permission: WardenRelation<T>,
    _accessToken?: string,
  ): Promise<string[]> {
    throw new Error(NOT_CONFIGURED);
  }

  async grantShare(_input: GrantShareInput): Promise<GrantShareResult> {
    return { success: false, error: NOT_CONFIGURED };
  }

  async revokeShare(_input: RevokeShareInput): Promise<RevokeShareResult> {
    return { success: false, error: NOT_CONFIGURED };
  }

  async listShares(_input: ShareTarget): Promise<ListSharesResult> {
    return { success: false, error: NOT_CONFIGURED };
  }

  async writeTuples(
    _tuples: AuthzTuple[],
    _accessToken?: string,
  ): Promise<TupleSyncResult> {
    return { success: false, error: NOT_CONFIGURED };
  }

  async deleteTuples(
    _tuples: AuthzTuple[],
    _accessToken?: string,
  ): Promise<TupleSyncResult> {
    return { success: false, error: NOT_CONFIGURED };
  }

  invalidateCache(_pattern: string): void {}

  clearCache(): void {}

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    return { healthy: false, message: NOT_CONFIGURED };
  }

  async close(): Promise<void> {}
}

export { DenyAllAuthzProvider };
