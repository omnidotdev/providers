import { WardenAuthzProvider } from "./warden";

import type { AuthzProvider } from "./interface";
import type { WardenAuthzProviderConfig } from "./warden";

type AuthzProviderConfig = WardenAuthzProviderConfig;

/**
 * Create an authorization provider.
 * @param config - Provider configuration
 * @returns Configured authorization provider instance
 * @throws When required config is missing
 */
const createAuthzProvider = (config: AuthzProviderConfig): AuthzProvider => {
  if (!config?.apiUrl) {
    throw new Error("WardenAuthzProvider requires apiUrl in config");
  }
  return new WardenAuthzProvider({ ...config, apiUrl: config.apiUrl });
};

export {
  WARDEN_RELATIONS,
  WARDEN_SHAREABLE_TYPES,
  WARDEN_SHARE_RELATIONS,
} from "./relations";
export {
  OMNI_PLATFORM_ID,
  createStaffGate,
  staffGateModeFromEnv,
} from "./staff";
export { WardenAuthzProvider } from "./warden";

export type {
  AuthzProvider,
  AuthzTuple,
  GrantShareInput,
  GrantShareResult,
  ListSharesResult,
  PermissionCheck,
  PermissionCheckResult,
  RevokeShareInput,
  RevokeShareResult,
  ShareFailure,
  ShareGrant,
  ShareTarget,
  TupleSyncResult,
} from "./interface";
export type {
  WardenRelation,
  WardenResourceType,
  WardenShareRelation,
  WardenShareableType,
} from "./relations";
export type {
  StaffCheckInput,
  StaffGate,
  StaffGateConfig,
  StaffGateMode,
  StaffLevel,
} from "./staff";
export type { WardenAuthzProviderConfig } from "./warden";
export type { AuthzProviderConfig };
export { createAuthzProvider };
