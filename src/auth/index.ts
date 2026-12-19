// The resource-server token check lives with the GraphQL auth helpers (it
// shares their userinfo cache) and is re-exported here so APIs whose
// PostGraphile predates the graphql entry's plugins, and plain REST routes,
// can use it without importing that entry
export {
  ACCESS_TOKEN_ERROR,
  createAccessTokenVerifier,
  isJwtFormat,
  resolveAccessTokenMode,
} from "../graphql/accessToken";
export {
  AuthenticationError,
  createAuthQueryClient,
  createGetOrganizationClaimsFromCache,
  extractBearerToken,
} from "../graphql/authentication";
export {
  ACCESS_TOKEN_REFUSAL,
  AccessTokenRefusedError,
} from "./accessTokenRefused";
export { createAuthCache } from "./cache";
export { extractOrgClaims } from "./claims";
export {
  GATEKEEPER_CLIENT_IP_HEADER,
  GATEKEEPER_FORWARDER_HEADER,
  gatekeeperForwardingHeaders,
} from "./gatekeeperForwarding";
export {
  GatekeeperOrgClient,
  GatekeeperOrgError,
  formatRelativeTime,
  getInviteTimeInfo,
  isInvitationExpired,
  validateInvitation,
} from "./gatekeeperOrg";
export { createGetAuth } from "./getAuth";
export { buildIdpLogoutUrl } from "./idpLogout";
export { verifyAccessToken } from "./jwt";
export { createOmniOAuthConfig } from "./oauth";
export { createOidcClient } from "./oidc";
export {
  createOrganizationHydrator,
  isSlimOrganizationClaim,
} from "./organizations";
export { redactSessionToken } from "./redactSessionToken";
export { fetchUserInfo, resolveAccessToken } from "./resolve";
export { hashIdpSession, needsSignIn } from "./sessionStatus";
export { switchAccountParams } from "./switchAccount";
export {
  ensureFreshAccessToken,
  isIdTokenExpired,
  isInvalidGrant,
} from "./token";
export { OMNI_CLAIMS_NAMESPACE } from "./types";
export { UserInfoError, isAccessTokenRejected } from "./userInfoError";
export {
  normalizeWorkspaceLinks,
  publicWorkspaceLinks,
} from "./workspaceLinks";

export type {
  AccessTokenMode,
  AccessTokenVerifier,
  AccessTokenVerifierConfig,
  VerifiedAccessToken,
} from "../graphql/accessToken";
export type { AccessTokenRefusal } from "./accessTokenRefused";
export type { AuthCache, AuthCacheConfig, CachedAuthData } from "./cache";
export type { GatekeeperForwarder } from "./gatekeeperForwarding";
export type {
  GatekeeperInvitation,
  GatekeeperMember,
  GatekeeperMemberRole,
  GatekeeperOrganization,
  InvitationValidationResult,
  InviteTimeInfo,
  ValidateInvitationParams,
} from "./gatekeeperOrg";
export type {
  BetterAuthApi,
  GetAuthConfig,
  GetAuthOptions,
  GetAuthSession,
  ResolveRowIdFn,
  ResolveRowIdParams,
  SetCookieFn,
} from "./getAuth";
export type { IdpLogoutConfig } from "./idpLogout";
export type { VerifyAccessTokenConfig } from "./jwt";
export type { OmniOAuthConfig } from "./oauth";
export type {
  OidcClient,
  OidcClientConfig,
  OidcDiscovery,
} from "./oidc";
export type {
  HydrateOptions,
  OrganizationHydrator,
  OrganizationHydratorConfig,
} from "./organizations";
export type {
  IntrospectionClient,
  OpaqueTokenIntrospection,
  OpaqueTokenRule,
  ResolveAccessTokenConfig,
} from "./resolve";
export type { AuthStatus } from "./sessionStatus";
export type { EnsureFreshTokenConfig, TokenResult } from "./token";
export type {
  OrganizationClaim,
  TokenPayload,
  UserInfoClaims,
  WorkspaceLink,
  WorkspaceLinkVisibility,
} from "./types";
