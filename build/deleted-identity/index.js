var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/deleted-identity/deletedIdentity.ts
var { createHash } = __require("node:crypto");
import { eq, sql } from "drizzle-orm";
import { getTableConfig, pgTable, text, timestamp } from "drizzle-orm/pg-core";
var deletedIdentityTable = pgTable("deleted_identity", {
  identityHash: text("identity_hash").primaryKey(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).defaultNow().notNull()
});
var deletedIdentitySmartTags = {
  class: { deleted_identity: { tags: { behavior: "-*" } } }
};
var deletedIdentityContractMismatches = (table) => {
  const { name, schema, columns } = getTableConfig(table);
  const mismatches = [];
  if (name !== "deleted_identity")
    mismatches.push(`table is "${name}", not "deleted_identity"`);
  if (schema !== undefined && schema !== "public")
    mismatches.push(`table is in schema "${schema}", not the default one`);
  const byName = new Map(columns.map((column) => [column.name, column]));
  const identityHash = byName.get("identity_hash");
  const deletedAt = byName.get("deleted_at");
  if (!identityHash)
    mismatches.push('no "identity_hash" column');
  else {
    if (identityHash.getSQLType() !== "text")
      mismatches.push('"identity_hash" is not text');
    if (!identityHash.primary)
      mismatches.push('"identity_hash" is not the primary key');
  }
  if (!deletedAt)
    mismatches.push('no "deleted_at" column');
  else {
    if (!/^timestamp(\s*\(\d+\))? with time zone$/.test(deletedAt.getSQLType()))
      mismatches.push('"deleted_at" is not a timestamp with time zone');
    if (!deletedAt.notNull)
      mismatches.push('"deleted_at" is nullable');
    if (!deletedAt.hasDefault)
      mismatches.push('"deleted_at" has no default');
  }
  for (const column of columns) {
    if (column.name === "identity_hash" || column.name === "deleted_at")
      continue;
    if (column.notNull && !column.hasDefault)
      mismatches.push(`"${column.name}" is required but has no default`);
  }
  return mismatches;
};
var DELETED_IDENTITY_LOCK_NAMESPACE = 1957406;
var assertIdentityProviderId = (identityProviderId) => {
  if (!identityProviderId)
    throw new TypeError("identityProviderId must be a non-empty string");
};
var deletedIdentityHash = (identityProviderId) => {
  assertIdentityProviderId(identityProviderId);
  return createHash("sha256").update(identityProviderId.toLowerCase()).digest("hex");
};
var STATEMENT_SNAPSHOT_LEVELS = new Set([
  "read committed",
  "read uncommitted"
]);
var rowsOf = (result) => Array.isArray(result) ? result : result?.rows ?? [];
var lockIdentity = async (tx, identityProviderId) => {
  const hash = deletedIdentityHash(identityProviderId);
  const namespace = DELETED_IDENTITY_LOCK_NAMESPACE;
  const [row] = rowsOf(await tx.execute(sql`select
        pg_advisory_xact_lock(${namespace}::int, hashtext(${hash})),
        current_setting('transaction_isolation') as isolation`));
  const isolation = String(row?.isolation);
  if (!STATEMENT_SNAPSHOT_LEVELS.has(isolation))
    throw new Error(`Deleted identity guard needs read committed, not ${isolation}`);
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
}, { isolationLevel: "read committed" });
export {
  DELETED_IDENTITY_LOCK_NAMESPACE,
  deletedIdentityContractMismatches,
  deletedIdentityHash,
  deletedIdentitySmartTags,
  deletedIdentityTable,
  isDeletedIdentity,
  lockIdentity,
  recordDeletedIdentity,
  upsertActiveUser
};
