import { createHash } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { getTableConfig, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type {
  PgDatabase,
  PgQueryResultHKT,
  PgTable,
} from "drizzle-orm/pg-core";

/**
 * A Drizzle Postgres database or transaction, on any driver (node-postgres,
 * Bun SQL, postgres.js, PGlite) and with any schema
 */
// biome-ignore lint/suspicious/noExplicitAny: accepts every service's schema
export type IdentityDb = PgDatabase<PgQueryResultHKT, any, any>;

/** The transaction `db.transaction` hands its callback, typed for `TDb` */
export type IdentityTransaction<TDb extends IdentityDb> = Parameters<
  Parameters<TDb["transaction"]>[0]
>[0];

/**
 * Deleted identity table: one row per deleted Gatekeeper account, keyed by
 * {@link deletedIdentityHash} of its id, never the id itself. The functions
 * here read and write it by this definition.
 *
 * The contract a service declares in its own Drizzle schema, so its own
 * `bun db:generate` creates the table (drizzle-kit loads schema files with
 * `require`, which cannot load this ESM entry, so the schema cannot import it):
 *
 * ```ts
 * export const deletedIdentityTable = pgTable("deleted_identity", {
 *   identityHash: text("identity_hash").primaryKey(),
 *   deletedAt: timestamp("deleted_at", { withTimezone: true })
 *     .defaultNow()
 *     .notNull(),
 * });
 *
 * // In the Graphile preset's plugins
 * makeJSONPgSmartTagsPlugin({ version: 1, config: deletedIdentitySmartTags });
 * ```
 *
 * In the default schema (`public`). Every service must also keep it out of
 * its generated GraphQL schema by applying {@link deletedIdentitySmartTags}:
 * otherwise the generated CRUD mutations let a caller delete a record, and the
 * deleted account can sign in and be created again. Assert the declaration in
 * a test with {@link deletedIdentityContractMismatches}. Column names are
 * explicit, so the service's Drizzle `casing` setting does not change them
 */
export const deletedIdentityTable = pgTable("deleted_identity", {
  // SHA-256 of the lowercased Gatekeeper id, hex
  identityHash: text("identity_hash").primaryKey(),
  deletedAt: timestamp("deleted_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * PostGraphile smart tags that keep `deleted_identity` out of the generated
 * GraphQL schema entirely (no type, query, or mutation). Required in every
 * service that has the table: pass it as the `config` of
 * `makeJSONPgSmartTagsPlugin`, or spread its `class` entries into the
 * service's own smart tags config
 */
export const deletedIdentitySmartTags = {
  class: { deleted_identity: { tags: { behavior: "-*" } } },
} as const;

/**
 * How a service's own `deleted_identity` declaration differs from the
 * contract {@link deletedIdentityTable} documents, as readable lines. Empty
 * when it matches; assert that in a test, so a drifted declaration fails
 * there instead of in production
 */
export const deletedIdentityContractMismatches = (table: PgTable): string[] => {
  const { name, schema, columns } = getTableConfig(table);
  const mismatches: string[] = [];

  if (name !== "deleted_identity")
    mismatches.push(`table is "${name}", not "deleted_identity"`);
  if (schema !== undefined && schema !== "public")
    mismatches.push(`table is in schema "${schema}", not the default one`);

  const byName = new Map(columns.map((column) => [column.name, column]));
  const identityHash = byName.get("identity_hash");
  const deletedAt = byName.get("deleted_at");

  if (!identityHash) mismatches.push('no "identity_hash" column');
  else {
    if (identityHash.getSQLType() !== "text")
      mismatches.push('"identity_hash" is not text');
    if (!identityHash.primary)
      mismatches.push('"identity_hash" is not the primary key');
  }

  if (!deletedAt) mismatches.push('no "deleted_at" column');
  else {
    if (!/^timestamp(\s*\(\d+\))? with time zone$/.test(deletedAt.getSQLType()))
      mismatches.push('"deleted_at" is not a timestamp with time zone');
    if (!deletedAt.notNull) mismatches.push('"deleted_at" is nullable');
    if (!deletedAt.hasDefault) mismatches.push('"deleted_at" has no default');
  }

  for (const column of columns) {
    if (column.name === "identity_hash" || column.name === "deleted_at")
      continue;
    // Recording inserts only the hash, so any other column must fill itself
    if (column.notNull && !column.hasDefault)
      mismatches.push(`"${column.name}" is required but has no default`);
  }

  return mismatches;
};

/**
 * Advisory lock namespace for an account's deletion record: the first key of
 * the two-key form, which never collides with a one-key bigint lock. Shared
 * with the guards channel-api and bifrost-api carried before this module, so
 * a service moving onto it keeps the same lock
 */
export const DELETED_IDENTITY_LOCK_NAMESPACE = 0x1d_de1e;

const assertIdentityProviderId = (identityProviderId: string) => {
  if (!identityProviderId)
    throw new TypeError("identityProviderId must be a non-empty string");
};

/**
 * How a deleted account is recorded: the SHA-256 of its Gatekeeper id,
 * lowercased (Gatekeeper ids are uuids, which compare case-insensitively, so
 * every spelling of one is the same account), hex
 */
export const deletedIdentityHash = (identityProviderId: string): string => {
  assertIdentityProviderId(identityProviderId);

  return createHash("sha256")
    .update(identityProviderId.toLowerCase())
    .digest("hex");
};

/**
 * Isolation levels under which each statement reads what committed before it
 * started, which the lock relies on (Postgres runs `read uncommitted` as
 * `read committed`)
 */
const STATEMENT_SNAPSHOT_LEVELS = new Set([
  "read committed",
  "read uncommitted",
]);

/** Rows of a raw `execute` result, whichever shape the driver returns */
const rowsOf = (result: unknown): Record<string, unknown>[] =>
  (Array.isArray(result)
    ? result
    : ((result as { rows?: unknown[] } | null)?.rows ?? [])) as Record<
    string,
    unknown
  >[];

/**
 * Take, until `tx` ends, the lock that orders an account's deletion against
 * a request creating its user: whichever holds it first, the other waits
 * until it commits, then reads what it wrote. Take it before any row lock in
 * the same transaction, so the two never deadlock.
 *
 * `tx` must be a `read committed` transaction. Under `repeatable read` or
 * `serializable` the transaction reads from a snapshot taken when this
 * statement started, before the wait, so it would miss what the other side
 * committed meanwhile; this throws there instead of guarding nothing.
 *
 * Only meaningful inside a transaction: outside one, Postgres releases it as
 * soon as the statement ends
 */
export const lockIdentity = async (
  tx: IdentityDb,
  identityProviderId: string,
): Promise<void> => {
  const hash = deletedIdentityHash(identityProviderId);
  const namespace = DELETED_IDENTITY_LOCK_NAMESPACE;

  const [row] = rowsOf(
    await tx.execute(
      sql`select
        pg_advisory_xact_lock(${namespace}::int, hashtext(${hash})),
        current_setting('transaction_isolation') as isolation`,
    ),
  );
  const isolation = String(row?.isolation);

  if (!STATEMENT_SNAPSHOT_LEVELS.has(isolation))
    throw new Error(
      `Deleted identity guard needs read committed, not ${isolation}`,
    );
};

/**
 * Record, in `tx`, that Gatekeeper account `identityProviderId` was deleted.
 *
 * Call it first in the `user.deleted` transaction, which must be
 * `read committed` (start it with `{ isolationLevel: "read committed" }`
 * when the database default may differ; this throws otherwise), before
 * deleting the account's rows: it takes the identity lock
 * ({@link lockIdentity}) ahead of any row lock, so a request creating the
 * user either commits before the deletion reads the user (and is deleted with
 * it) or waits and is refused.
 * Idempotent, since Gatekeeper delivers `user.deleted` twice
 * @returns Whether this call recorded it (false when already recorded)
 */
export const recordDeletedIdentity = async (
  tx: IdentityDb,
  identityProviderId: string,
): Promise<boolean> => {
  await lockIdentity(tx, identityProviderId);

  const recorded = await tx
    .insert(deletedIdentityTable)
    .values({ identityHash: deletedIdentityHash(identityProviderId) })
    .onConflictDoNothing()
    .returning({ identityHash: deletedIdentityTable.identityHash });

  return recorded.length > 0;
};

/**
 * Whether Gatekeeper account `identityProviderId` was deleted. A plain read:
 * to act on the answer without racing a deletion, use
 * {@link upsertActiveUser}, which reads it under the identity lock
 */
export const isDeletedIdentity = async (
  db: IdentityDb,
  identityProviderId: string,
): Promise<boolean> => {
  const [row] = await db
    .select({ identityHash: deletedIdentityTable.identityHash })
    .from(deletedIdentityTable)
    .where(
      eq(
        deletedIdentityTable.identityHash,
        deletedIdentityHash(identityProviderId),
      ),
    )
    .limit(1);

  return row !== undefined;
};

/**
 * Create or refresh the local user for a verified Gatekeeper account, unless
 * the account was deleted.
 *
 * Runs `upsert` in a transaction that first takes the identity lock and reads
 * the deletion record, so a token still valid after the account's deletion
 * (cached claims, an unexpired JWT) cannot bring its user back. `upsert` gets
 * the transaction: write the user (and anything else created from the token,
 * like workspace rows) through it.
 *
 * The transaction is started `read committed`, whatever the database
 * default. When `db` is itself a transaction, `upsert` runs in a savepoint of
 * it, which must already be `read committed` (this throws otherwise).
 *
 * Costs a transaction per call. A service that resolves the user on every
 * request can look the user up first and call this only when it is missing,
 * as long as its `user.deleted` handler deletes the user in the same
 * transaction as {@link recordDeletedIdentity}
 * @returns What `upsert` returned, or null when the account was deleted
 */
export const upsertActiveUser = <TDb extends IdentityDb, TUser>(
  db: TDb,
  identityProviderId: string,
  upsert: (tx: IdentityTransaction<TDb>) => Promise<TUser>,
): Promise<TUser | null> =>
  db.transaction(
    async (tx) => {
      await lockIdentity(tx, identityProviderId);

      if (await isDeletedIdentity(tx, identityProviderId)) return null;

      // `tx` is typed from the `IdentityDb` constraint; at runtime it is the
      // transaction of `db` itself
      return upsert(tx as IdentityTransaction<TDb>);
    },
    { isolationLevel: "read committed" },
  );
