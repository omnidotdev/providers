// Auth

// API Key
export {
  GatekeeperApiKeyProvider,
  NoopApiKeyProvider,
  createApiKeyProvider,
} from "./apiKey";
export {
  ACCESS_TOKEN_ERROR,
  ACCESS_TOKEN_REFUSAL,
  AccessTokenRefusedError,
  AuthenticationError,
  GatekeeperOrgClient,
  GatekeeperOrgError,
  OMNI_CLAIMS_NAMESPACE,
  createAccessTokenVerifier,
  createAuthCache,
  createAuthQueryClient,
  createGetAuth,
  createGetOrganizationClaimsFromCache,
  createOidcClient,
  createOmniOAuthConfig,
  createOrganizationHydrator,
  ensureFreshAccessToken,
  extractBearerToken,
  extractOrgClaims,
  fetchUserInfo,
  isInvalidGrant,
  isJwtFormat,
  isSlimOrganizationClaim,
  normalizeWorkspaceLinks,
  publicWorkspaceLinks,
  resolveAccessToken,
  resolveAccessTokenMode,
  verifyAccessToken,
} from "./auth";
// AuthZ
export {
  OMNI_PLATFORM_ID,
  WARDEN_RELATIONS,
  WARDEN_SHAREABLE_TYPES,
  WARDEN_SHARE_RELATIONS,
  WardenAuthzProvider,
  createAuthzProvider,
  createStaffGate,
  staffGateModeFromEnv,
} from "./authz";
// Billing
export {
  AetherBillingProvider,
  BILLING_WRITE_FAILED_EVENT,
  CENTS_PER_CREDIT,
  CREDITS_PER_USD,
  DEFAULT_CREDIT_COGS_MARKUP,
  NoopBillingProvider,
  accountCreditDisplay,
  createBillingProvider,
  createEntitlementCapResolver,
  createSpendBreaker,
  createStaticCapResolver,
  creditsFromBalanceUsd,
  creditsFromChargeUsd,
  creditsFromCostCents,
  formatCredits,
  formatMinorAmount,
  isPermissionError,
  isWithinLimit,
  probeWriteScope,
  safePaymentWrite,
  usdFromCredits,
  utcDayKey,
} from "./billing";
// Brand
export {
  OMNI_COMMUNITY_SOCIAL_LINKS,
  OMNI_SOCIALS,
  OMNI_SOCIAL_LINKS,
} from "./brand";
// Catalog
export {
  BRAND_TOKENS_EXTENSION,
  NEW_PRODUCT_WINDOW_DAYS,
  PUBLIC_CATALOG_QUERY,
  fetchPublicCatalog,
  normalizePublicCatalog,
  productLifecycleBadge,
  toBrandTokens,
} from "./catalog";
// Copy
export { formatCount, pluralize } from "./copy";
// Events
export {
  HttpEventsProvider,
  IggyEventsProvider,
  NoopEventsProvider,
  createEventsProvider,
  eventMeta,
  registerSchemas,
} from "./events";
// Flags
export {
  NoopFlagProvider,
  UnleashFlagProvider,
  createFlagProvider,
} from "./flags";
// Legal
export {
  LEGAL_BASE_URL,
  LEGAL_CONTACTS,
  LEGAL_FOOTER_LINKS,
  LEGAL_LINKS,
  LEGAL_URLS,
} from "./legal";
// Moderation
export {
  createModerator,
  getApprovedImage,
  getImageReview,
  imageReviewHash,
} from "./moderation";
// Notifications
export {
  NoopNotificationProvider,
  createNotificationProvider,
} from "./notifications";
// Server
export {
  DEFAULT_TRUSTED_PROXY_HOPS,
  SECURITY_HEADERS,
  clientIp,
  clientIpKey,
  identityKey,
  rateLimitAddress,
} from "./server";
// Social
export {
  GatekeeperSocialProvider,
  createSocialProvider,
} from "./social";
// Storage
export {
  NoopStorageProvider,
  S3StorageProvider,
  S3_CONNECTION_TIMEOUT_MS,
  S3_REQUEST_TIMEOUT_MS,
  buildResilientRequestHandler,
  createResilientS3Client,
  createStorageProvider,
} from "./storage";
// Utilities
export { TtlCache } from "./util/cache";
export { CircuitBreaker } from "./util/circuitBreaker";

export type {
  ApiKeyInfo,
  ApiKeyProvider,
  ApiKeyProviderConfig,
  GatekeeperApiKeyProviderConfig,
  NoopApiKeyProviderConfig,
} from "./apiKey";
export type {
  AccessTokenMode,
  AccessTokenRefusal,
  AccessTokenVerifier,
  AccessTokenVerifierConfig,
  AuthCache,
  AuthCacheConfig,
  BetterAuthApi,
  CachedAuthData,
  EnsureFreshTokenConfig,
  GatekeeperInvitation,
  GatekeeperMember,
  GatekeeperMemberRole,
  GatekeeperOrganization,
  GetAuthConfig,
  GetAuthSession,
  IntrospectionClient,
  OidcClient,
  OidcClientConfig,
  OidcDiscovery,
  OmniOAuthConfig,
  OpaqueTokenIntrospection,
  OpaqueTokenRule,
  OrganizationClaim,
  OrganizationHydrator,
  OrganizationHydratorConfig,
  ResolveAccessTokenConfig,
  SetCookieFn,
  TokenPayload,
  TokenResult,
  UserInfoClaims,
  VerifiedAccessToken,
  VerifyAccessTokenConfig,
  WorkspaceLink,
  WorkspaceLinkVisibility,
} from "./auth";
export type {
  AuthzProvider,
  AuthzProviderConfig,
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
  StaffCheckInput,
  StaffGate,
  StaffGateConfig,
  StaffGateMode,
  StaffLevel,
  TupleSyncResult,
  WardenAuthzProviderConfig,
  WardenRelation,
  WardenResourceType,
  WardenShareRelation,
  WardenShareableType,
} from "./authz";
export type {
  AccountCredit,
  AccountCreditDisplay,
  AetherBillingProviderConfig,
  AlertEventsProvider,
  BillingProvider,
  BillingProviderConfig,
  CapResolver,
  CheckoutParams,
  CheckoutWithWorkspaceParams,
  CheckoutWithWorkspaceResponse,
  Entitlement,
  EntitlementCapResolverConfig,
  EntitlementValue,
  EntitlementsResponse,
  EntitlementsResult,
  NoopBillingProviderConfig,
  Price,
  Product,
  Recurring,
  SafePaymentWriteOptions,
  ScopeProbeResult,
  SpendBreaker,
  Subscription,
} from "./billing";
export type { OmniSocial } from "./brand";
export type {
  BrandTokens,
  FetchPublicCatalogOptions,
  ProductLifecycleBadge,
  ProductLogo,
  PublicBundle,
  PublicCatalog,
  PublicConnection,
  PublicProduct,
  PublicRealm,
} from "./catalog";
export type {
  EmitResult,
  EventActor,
  EventInput,
  EventsProvider,
  EventsProviderConfig,
  EventsProviderStatus,
  HttpEventsProviderConfig,
  IggyEventsProviderConfig,
  NoopEventsProviderConfig,
  RegisteredSchema,
  SchemaRegistration,
  SubscriptionCreated,
  SubscriptionInput,
} from "./events";
// Note: events Subscription is not re-exported here to avoid conflict
// with billing Subscription. Import from "@omnidotdev/providers/events".
export type {
  FlagContext,
  FlagProvider,
  FlagProviderConfig,
  NoopFlagProviderConfig,
  UnleashFlagProviderConfig,
} from "./flags";
export type {
  ImageReviewConfig,
  ImageReviewStatus,
  ModerationResult,
  Moderator,
  ModeratorConfig,
} from "./moderation";
export type {
  EmailAttachment,
  EmailParams,
  EmailRecipientResult,
  EmailResult,
  NoopNotificationProviderConfig,
  NotificationProvider,
  NotificationProviderConfig,
} from "./notifications";
export type {
  HeadersLike,
  IdentityKeySource,
  IdentitySource,
} from "./server";
export type {
  GatekeeperSocialProviderConfig,
  SocialConnectionDTO,
  SocialProvider,
} from "./social";
export type {
  NoopStorageProviderConfig,
  PresignedParams,
  PresignedResult,
  S3StorageProviderConfig,
  StorageProvider,
  StorageProviderConfig,
  UploadParams,
  UploadResult,
} from "./storage";
export type { TtlCacheConfig } from "./util/cache";
export type { CircuitBreakerConfig } from "./util/circuitBreaker";
