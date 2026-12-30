export {
  AccountCreditNotice,
  type AccountCreditNoticeProps,
} from "./AccountCreditNotice";
export {
  type HubCreditsParams,
  type HubInvoicesParams,
  type HubLinkOptions,
  type HubManageParams,
  type HubPlanInterval,
  type HubPlanParams,
  accountUrl,
  hubCreditsUrl,
  hubInvoicesUrl,
  hubManageUrl,
  hubPlanUrl,
  hubPrivacyUrl,
  workspacesUrl,
} from "./accountUrl";
export {
  EmailSuggestion,
  type EmailSuggestionProps,
} from "./EmailSuggestion";
export { EventsProvider, useEvents } from "./EventsProvider";
export {
  ManageTeamLink,
  type ManageTeamLinkProps,
  gatekeeperOrgManageUrl,
} from "./ManageTeamLink";
export {
  RETURN_PATH_PARAM,
  safeReturnPath,
  validateReturnSearch,
} from "./returnPath";
export {
  SessionRecoveryNotice,
  type SessionRecoveryNoticeProps,
} from "./SessionRecoveryNotice";
export { startSignInOnce } from "./sessionRecovery";
export {
  type CreateWorkspaceFlowParams,
  type CreateWorkspaceStatus,
  type NamespaceAvailability,
  type UseCreateWorkspaceOptions,
  type UseCreateWorkspaceResult,
  createWorkspaceFlow,
  useCreateWorkspace,
} from "./useCreateWorkspace";
export {
  type IdentityCheck,
  type SessionRecoveryState,
  type UseIdentitySyncOptions,
  type UseIdentitySyncResult,
  checkIdentity,
  useIdentitySync,
} from "./useIdentitySync";
export {
  type RememberedAccount,
  type UseRememberedAccountsOptions,
  fetchRememberedAccounts,
  otherRememberedAccounts,
  useRememberedAccounts,
} from "./useRememberedAccounts";
export { useSessionRefresh } from "./useSessionRefresh";
export {
  type WorkspaceClaim,
  WorkspaceProvider,
  // deprecated aliases: prefer the Workspace-named exports
  WorkspaceProvider as OrganizationProvider,
  useWorkspace,
  useWorkspace as useOrganization,
} from "./WorkspaceProvider";
