var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/deleted-identity/deletedIdentity.ts
var { createHash } = __require("node:crypto");
import { eq, sql } from "drizzle-orm";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
var deletedIdentityTable = pgTable("deleted_identity", {
  identityHash: text("identity_hash").primaryKey(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).defaultNow().notNull()
});
var DELETED_IDENTITY_LOCK_NAMESPACE = 1957406;
var assertIdentityProviderId = (identityProviderId) => {
  if (!identityProviderId)
    throw new TypeError("identityProviderId must be a non-empty string");
};
var deletedIdentityHash = (identityProviderId) => {
  assertIdentityProviderId(identityProviderId);
  return createHash("sha256").update(identityProviderId.toLowerCase()).digest("hex");
};
var lockIdentity = async (tx, identityProviderId) => {
  await tx.execute(sql`select pg_advisory_xact_lock(${DELETED_IDENTITY_LOCK_NAMESPACE}::int, hashtext(${deletedIdentityHash(identityProviderId)}))`);
};
var recordDeletedIdentity = async (tx, identityProviderId) => {
  await lockIdentity(tx, identityProviderId);
  const recorded = await tx.insert(deletedIdentityTable).values({ identityHash: deletedIdentityHash(identityProviderId) }).onConflictDoNothing().returning({ identityHash: deletedIdentityTable.identityHash });
  return recorded.length > 0;
};
var isDeletedIdentity = async (db, identityProviderId) => {
  const [row] = await db.select({ identityHash: deletedIdentityTable.identityHash }).from(deletedIdentityTable).where(eq(deletedIdentityTable.identityHash, deletedIdentityHash(identityProviderId))).limit(1);
  return row !== undefined;
};
var upsertActiveUser = (db, identityProviderId, upsert) => db.transaction(async (tx) => {
  await lockIdentity(tx, identityProviderId);
  if (await isDeletedIdentity(tx, identityProviderId))
    return null;
  return upsert(tx);
});
export {
  DELETED_IDENTITY_LOCK_NAMESPACE,
  deletedIdentityHash,
  deletedIdentityTable,
  isDeletedIdentity,
  lockIdentity,
  recordDeletedIdentity,
  upsertActiveUser
};
