import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "bun:test";

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, uuid } from "drizzle-orm/pg-core";
import { Pool } from "pg";

import {
  deletedIdentityTable,
  isDeletedIdentity,
  recordDeletedIdentity,
  upsertActiveUser,
} from "./deletedIdentity";

/**
 * Races between a deletion and a sign-in, on a real Postgres: advisory locks
 * only order separate sessions, which PGlite (one session) cannot show. Set
 * `PROVIDERS_TEST_DATABASE_URL` to a disposable database to run them (CI
 * starts one)
 */
const DATABASE_URL = process.env.PROVIDERS_TEST_DATABASE_URL;

const userTable = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  identityProviderId: uuid("identity_provider_id").notNull().unique(),
});

const ID = "5d0f3a52-0b8e-4c1f-a9c4-1f6b2e7d8c90";

/** A promise and the function that settles it */
const gate = () => {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });

  return { open, opened };
};

/** Whether `promise` is still pending after other sessions had time to run */
const isPending = async (promise: Promise<unknown>) => {
  const pending = Symbol("pending");
  const result = await Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(pending), 300)),
  ]);

  return result === pending;
};

describe.skipIf(!DATABASE_URL)("deleted identity on Postgres", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;

  const upsertUser = (tx: Pick<typeof db, "insert">) =>
    tx
      .insert(userTable)
      .values({ identityProviderId: ID })
      .onConflictDoUpdate({
        target: userTable.identityProviderId,
        set: { identityProviderId: ID },
      })
      .returning()
      .then(([user]) => user);

  /** The `user.deleted` handler shape the module documents */
  const deleteAccount = (beforeCommit?: Promise<void>) =>
    db.transaction(async (tx) => {
      await recordDeletedIdentity(tx, ID);
      await tx.delete(userTable).where(eq(userTable.identityProviderId, ID));
      await beforeCommit;
    });

  const users = () => db.select().from(userTable);

  beforeAll(async () => {
    pool = new Pool({ connectionString: DATABASE_URL, max: 4 });
    db = drizzle({ client: pool });

    await db.execute(sql`drop table if exists deleted_identity, "user"`);
    await db.execute(sql`
      create table deleted_identity (
        identity_hash text primary key,
        deleted_at timestamp with time zone default now() not null
      )
    `);
    await db.execute(sql`
      create table "user" (
        id uuid primary key default gen_random_uuid(),
        identity_provider_id uuid not null unique
      )
    `);
  });

  afterAll(async () => {
    await db?.execute(sql`drop table if exists deleted_identity, "user"`);
    await pool?.end();
  });

  beforeEach(async () => {
    await db.delete(deletedIdentityTable);
    await db.delete(userTable);
  });

  it("a sign-in during a deletion waits for it, then is refused", async () => {
    await upsertActiveUser(db, ID, upsertUser);
    const commit = gate();

    const deletion = deleteAccount(commit.opened);
    // Let the deletion take the identity lock first
    await new Promise((resolve) => setTimeout(resolve, 100));
    const signIn = upsertActiveUser(db, ID, upsertUser);

    expect(await isPending(signIn)).toBe(true);

    commit.open();
    await deletion;

    expect(await signIn).toBeNull();
    expect(await users()).toEqual([]);
    expect(await isDeletedIdentity(db, ID)).toBe(true);
  });

  it("a deletion during a sign-in waits for it, then deletes its user", async () => {
    const commit = gate();
    let upserted = false;

    const signIn = upsertActiveUser(db, ID, async (tx) => {
      const user = await upsertUser(tx);
      upserted = true;
      await commit.opened;

      return user;
    });
    while (!upserted) await new Promise((resolve) => setTimeout(resolve, 10));
    const deletion = deleteAccount();

    expect(await isPending(deletion)).toBe(true);

    commit.open();

    expect(await signIn).not.toBeNull();
    await deletion;
    expect(await users()).toEqual([]);
    expect(await upsertActiveUser(db, ID, upsertUser)).toBeNull();
  });

  it("concurrent sign-ins after a deletion never bring the user back", async () => {
    await deleteAccount();

    const results = await Promise.all(
      Array.from({ length: 8 }, () => upsertActiveUser(db, ID, upsertUser)),
    );

    expect(results.every((user) => user === null)).toBe(true);
    expect(await users()).toEqual([]);
  });
});
