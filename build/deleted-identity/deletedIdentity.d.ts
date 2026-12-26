import type { PgDatabase, PgQueryResultHKT, PgTable } from "drizzle-orm/pg-core";
/**
 * A Drizzle Postgres database or transaction, on any driver (node-postgres,
 * Bun SQL, postgres.js, PGlite) and with any schema
 */
export type IdentityDb = PgDatabase<PgQueryResultHKT, any, any>;
/** The transaction `db.transaction` hands its callback, typed for `TDb` */
export type IdentityTransaction<TDb extends IdentityDb> = Parameters<Parameters<TDb["transaction"]>[0]>[0];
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
 * ```
 *
 * In the default schema (`public`), hidden from the generated GraphQL schema.
 * Assert the declaration in a test with
 * {@link deletedIdentityContractMismatches}. Column names are explicit, so the
 * service's Drizzle `casing` setting does not change them
 */
export declare const deletedIdentityTable: import("drizzle-orm/pg-core").PgTableWithColumns<{
    name: "deleted_identity";
    schema: undefined;
    columns: {
        identityHash: import("drizzle-orm/pg-core").PgColumn<{
            name: "identity_hash";
            tableName: "deleted_identity";
            dataType: "string";
            columnType: "PgText";
            data: string;
            driverParam: string;
            notNull: true;
            hasDefault: false;
            isPrimaryKey: true;
            isAutoincrement: false;
            hasRuntimeDefault: false;
            enumValues: [string, ...string[]];
            baseColumn: never;
            identity: undefined;
            generated: undefined;
        }, {}, {}>;
        deletedAt: import("drizzle-orm/pg-core").PgColumn<{
            name: "deleted_at";
            tableName: "deleted_identity";
            dataType: "date";
            columnType: "PgTimestamp";
            data: Date;
            driverParam: string;
            notNull: true;
            hasDefault: true;
            isPrimaryKey: false;
            isAutoincrement: false;
            hasRuntimeDefault: false;
            enumValues: undefined;
            baseColumn: never;
            identity: undefined;
            generated: undefined;
        }, {}, {}>;
    };
    dialect: "pg";
}>;
/**
 * How a service's own `deleted_identity` declaration differs from the
 * contract {@link deletedIdentityTable} documents, as readable lines. Empty
 * when it matches; assert that in a test, so a drifted declaration fails
 * there instead of in production
 */
export declare const deletedIdentityContractMismatches: (table: PgTable) => string[];
/**
 * Advisory lock namespace for an account's deletion record: the first key of
 * the two-key form, which never collides with a one-key bigint lock. Shared
 * with the guards channel-api and bifrost-api carried before this module, so
 * a service moving onto it keeps the same lock
 */
export declare const DELETED_IDENTITY_LOCK_NAMESPACE = 1957406;
/**
 * How a deleted account is recorded: the SHA-256 of its Gatekeeper id,
 * lowercased (Gatekeeper ids are uuids, which compare case-insensitively, so
 * every spelling of one is the same account), hex
 */
export declare const deletedIdentityHash: (identityProviderId: string) => string;
/**
 * Take, until `tx` ends, the lock that orders an account's deletion against
 * a request creating its user: whichever holds it first, the other waits
 * until it commits, then reads what it wrote. Take it before any row lock in
 * the same transaction, so the two never deadlock.
 *
 * Only meaningful inside a transaction: outside one, Postgres releases it as
 * soon as the statement ends
 */
export declare const lockIdentity: (tx: IdentityDb, identityProviderId: string) => Promise<void>;
/**
 * Record, in `tx`, that Gatekeeper account `identityProviderId` was deleted.
 *
 * Call it first in the `user.deleted` transaction, before deleting the
 * account's rows: it takes the identity lock ({@link lockIdentity}) ahead of
 * any row lock, so a request creating the user either commits before the
 * deletion reads the user (and is deleted with it) or waits and is refused.
 * Idempotent, since Gatekeeper delivers `user.deleted` twice
 * @returns Whether this call recorded it (false when already recorded)
 */
export declare const recordDeletedIdentity: (tx: IdentityDb, identityProviderId: string) => Promise<boolean>;
/**
 * Whether Gatekeeper account `identityProviderId` was deleted. A plain read:
 * to act on the answer without racing a deletion, use
 * {@link upsertActiveUser}, which reads it under the identity lock
 */
export declare const isDeletedIdentity: (db: IdentityDb, identityProviderId: string) => Promise<boolean>;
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
 * Costs a transaction per call. A service that resolves the user on every
 * request can look the user up first and call this only when it is missing,
 * as long as its `user.deleted` handler deletes the user in the same
 * transaction as {@link recordDeletedIdentity}
 * @returns What `upsert` returned, or null when the account was deleted
 */
export declare const upsertActiveUser: <TDb extends IdentityDb, TUser>(db: TDb, identityProviderId: string, upsert: (tx: IdentityTransaction<TDb>) => Promise<TUser>) => Promise<TUser | null>;
