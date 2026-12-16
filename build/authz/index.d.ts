import type { AuthzProvider } from "./interface";
import type { WardenAuthzProviderConfig } from "./warden";
type AuthzProviderConfig = WardenAuthzProviderConfig;
/**
 * Create an authorization provider.
 * @param config - Provider configuration
 * @returns Configured authorization provider instance. When `apiUrl` is
 *   missing, logs a warning and returns a fail-closed provider that denies
 *   every permission check, so a missing env var never crashes the app and
 *   never grants access
 */
declare const createAuthzProvider: (config: AuthzProviderConfig) => AuthzProvider;
export { DenyAllAuthzProvider } from "./denyAll";
export { WARDEN_RELATIONS, WARDEN_SHAREABLE_TYPES, WARDEN_SHARE_RELATIONS, } from "./relations";
export { OMNI_PLATFORM_ID, createStaffGate, staffGateModeFromEnv, } from "./staff";
export { WardenAuthzProvider } from "./warden";
export type { AuthzProvider, AuthzTuple, GrantShareInput, GrantShareResult, ListSharesResult, PermissionCheck, PermissionCheckResult, RevokeShareInput, RevokeShareResult, ShareFailure, ShareGrant, ShareTarget, TupleSyncResult, } from "./interface";
export type { WardenRelation, WardenResourceType, WardenShareRelation, WardenShareableType, } from "./relations";
export type { StaffCheckInput, StaffGate, StaffGateConfig, StaffGateMode, StaffLevel, } from "./staff";
export type { WardenAuthzProviderConfig } from "./warden";
export type { AuthzProviderConfig };
export { createAuthzProvider };
