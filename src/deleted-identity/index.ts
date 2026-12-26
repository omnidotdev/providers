/**
 * Deleted Gatekeeper accounts: a `deleted_identity` table (a SHA-256 of the
 * lowercased account id, never the id) each service declares in its own
 * schema and hides from GraphQL, recorded by its `user.deleted` handler and
 * checked under an advisory lock before the service creates a user from a
 * token, so a token still valid after the deletion cannot bring the account
 * back. `drizzle-orm` is an optional peer: only services that import this
 * entry need it (they already do)
 */
export {
  DELETED_IDENTITY_LOCK_NAMESPACE,
  deletedIdentityContractMismatches,
  deletedIdentityHash,
  deletedIdentitySmartTags,
  deletedIdentityTable,
  isDeletedIdentity,
  lockIdentity,
  recordDeletedIdentity,
  upsertActiveUser,
} from "./deletedIdentity";

export type { IdentityDb, IdentityTransaction } from "./deletedIdentity";
