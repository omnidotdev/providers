import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "bun:test";
import { createHash } from "node:crypto";

import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { pgSchema, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";

import {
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

const userTable = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  identityProviderId: uuid("identity_provider_id").notNull().unique(),
  email: text("email"),
});

const ID = "0b9e6f0e-7c55-4d55-9f43-6a3c1d2e4f5a";

let client: PGlite;
let db: ReturnType<typeof drizzle>;

/** Create or refresh the user for `id` through `tx` */
const upsertUser =
  (id: string, email: string) => async (tx: Pick<typeof db, "insert">) => {
    const [user] = await tx
      .insert(userTable)
      .values({ identityProviderId: id, email })
      .onConflictDoUpdate({
        target: userTable.identityProviderId,
        set: { email },
      })
      .returning();

    return user;
  };

beforeAll(async () => {
  client = await PGlite.create();
  db = drizzle({ client });

  // The documented contract for services that declare the table themselves
  await db.execute(sql`
    create table deleted_identity (
      identity_hash text primary key,
      deleted_at timestamp with time zone default now() not null
    )
  `);
  await db.execute(sql`
    create table "user" (
      id uuid primary key default gen_random_uuid(),
      identity_provider_id uuid not null unique,
      email text
    )
  `);
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.delete(deletedIdentityTable);
  await db.delete(userTable);
});

describe("deletedIdentityHash", () => {
  it("is the hex SHA-256 of the lowercased id", () => {
    expect(deletedIdentityHash(ID)).toBe(
      createHash("sha256").update(ID).digest("hex"),
    );
  });

  it("treats every spelling of an id as the same account", () => {
    expect(deletedIdentityHash(ID.toUpperCase())).toBe(deletedIdentityHash(ID));
  });

  it("refuses an empty id", () => {
    expect(() => deletedIdentityHash("")).toThrow(TypeError);
  });
});

describe("deletedIdentityTable", () => {
  it("names its columns explicitly, whatever the service's casing", () => {
    expect(deletedIdentityTable.identityHash.name).toBe("identity_hash");
    expect(deletedIdentityTable.deletedAt.name).toBe("deleted_at");
  });
});

describe("deletedIdentitySmartTags", () => {
  it("removes every generated behavior from the table", () => {
    expect(deletedIdentitySmartTags).toEqual({
      class: { deleted_identity: { tags: { behavior: "-*" } } },
    });
  });
});

describe("isolation", () => {
  it("refuses to record inside a repeatable read transaction", async () => {
    const attempt = db.transaction((tx) => recordDeletedIdentity(tx, ID), {
      isolationLevel: "repeatable read",
    });

    await expect(attempt).rejects.toThrow("read committed");
    expect(await isDeletedIdentity(db, ID)).toBe(false);
  });

  it("refuses an outer transaction that is not read committed", async () => {
    const attempt = db.transaction(
      (tx) => upsertActiveUser(tx, ID, upsertUser(ID, "a@omni.dev")),
      { isolationLevel: "serializable" },
    );

    await expect(attempt).rejects.toThrow("read committed");
    expect(await db.select().from(userTable)).toEqual([]);
  });

  it("starts read committed whatever the session default", async () => {
    await db.execute(
      sql`set default_transaction_isolation = 'repeatable read'`,
    );

    try {
      const user = await upsertActiveUser(db, ID, upsertUser(ID, "a@omni.dev"));

      expect(user?.identityProviderId).toBe(ID);
    } finally {
      await db.execute(
        sql`set default_transaction_isolation = 'read committed'`,
      );
    }
  });
});

describe("deletedIdentityContractMismatches", () => {
  /** The declaration the contract documents, as a service writes it */
  const declared = () =>
    pgTable("deleted_identity", {
      identityHash: text("identity_hash").primaryKey(),
      deletedAt: timestamp("deleted_at", { withTimezone: true })
        .defaultNow()
        .notNull(),
    });

  it("accepts the documented declaration and the module's own table", () => {
    expect(deletedIdentityContractMismatches(declared())).toEqual([]);
    expect(deletedIdentityContractMismatches(deletedIdentityTable)).toEqual([]);
  });

  it("accepts a timestamp precision and extra columns that fill themselves", () => {
    const table = pgTable("deleted_identity", {
      identityHash: text("identity_hash").primaryKey(),
      deletedAt: timestamp("deleted_at", { precision: 6, withTimezone: true })
        .defaultNow()
        .notNull(),
      note: text("note"),
    });

    expect(deletedIdentityContractMismatches(table)).toEqual([]);
  });

  it("names every way a declaration drifts", () => {
    const table = pgSchema("app").table("deleted_identities", {
      identityHash: text().primaryKey(),
      deletedAt: timestamp("deleted_at"),
      reason: text("reason").notNull(),
    });

    expect(deletedIdentityContractMismatches(table)).toEqual([
      'table is "deleted_identities", not "deleted_identity"',
      'table is in schema "app", not the default one',
      'no "identity_hash" column',
      '"deleted_at" is not a timestamp with time zone',
      '"deleted_at" is nullable',
      '"deleted_at" has no default',
      // Without the explicit name the column is "identityHash", not the key
      '"identityHash" is required but has no default',
      '"reason" is required but has no default',
    ]);
  });

  it("refuses an identity hash that is not the text primary key", () => {
    const table = pgTable("deleted_identity", {
      identityHash: uuid("identity_hash").notNull(),
      deletedAt: timestamp("deleted_at", { withTimezone: true })
        .defaultNow()
        .notNull(),
    });

    expect(deletedIdentityContractMismatches(table)).toEqual([
      '"identity_hash" is not text',
      '"identity_hash" is not the primary key',
    ]);
  });
});

describe("recordDeletedIdentity", () => {
  it("stores the hash, never the id", async () => {
    await db.transaction((tx) => recordDeletedIdentity(tx, ID));

    const rows = await db.select().from(deletedIdentityTable);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.identityHash).toBe(deletedIdentityHash(ID));
    expect(rows[0]?.deletedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(rows)).not.toContain(ID);
  });

  it("is idempotent, so a redelivered user.deleted changes nothing", async () => {
    const first = await db.transaction((tx) => recordDeletedIdentity(tx, ID));
    const [before] = await db.select().from(deletedIdentityTable);

    const second = await db.transaction((tx) =>
      recordDeletedIdentity(tx, ID.toUpperCase()),
    );
    const rows = await db.select().from(deletedIdentityTable);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(rows).toEqual(before ? [before] : []);
  });

  it("rolls back with the deletion it belongs to", async () => {
    await db
      .transaction(async (tx) => {
        await recordDeletedIdentity(tx, ID);
        throw new Error("deletion failed");
      })
      .catch(() => {});

    expect(await isDeletedIdentity(db, ID)).toBe(false);
  });
});

describe("isDeletedIdentity", () => {
  it("is false for an account never deleted", async () => {
    expect(await isDeletedIdentity(db, ID)).toBe(false);
  });

  it("is true once recorded, in any spelling", async () => {
    await db.transaction((tx) => recordDeletedIdentity(tx, ID));

    expect(await isDeletedIdentity(db, ID)).toBe(true);
    expect(await isDeletedIdentity(db, ID.toUpperCase())).toBe(true);
  });
});

describe("lockIdentity", () => {
  it("takes the two-key transaction lock in the shared namespace", async () => {
    const held = await db.transaction(async (tx) => {
      await lockIdentity(tx, ID);

      return tx.execute(
        sql`select classid, objid, objsubid from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()`,
      );
    });

    expect(held.rows).toEqual([
      expect.objectContaining({
        classid: DELETED_IDENTITY_LOCK_NAMESPACE,
        objsubid: 2,
      }),
    ]);
  });
});

describe("upsertActiveUser", () => {
  it("creates the user for an account never deleted", async () => {
    const user = await upsertActiveUser(db, ID, upsertUser(ID, "a@omni.dev"));

    expect(user?.identityProviderId).toBe(ID);
    expect(user?.email).toBe("a@omni.dev");
  });

  it("refreshes an existing user", async () => {
    await upsertActiveUser(db, ID, upsertUser(ID, "a@omni.dev"));
    const user = await upsertActiveUser(db, ID, upsertUser(ID, "b@omni.dev"));

    const rows = await db.select().from(userTable);

    expect(rows).toHaveLength(1);
    expect(user?.email).toBe("b@omni.dev");
  });

  it("refuses a deleted account without running the upsert", async () => {
    await db.transaction((tx) => recordDeletedIdentity(tx, ID));
    let ran = false;

    const user = await upsertActiveUser(db, ID.toUpperCase(), async (tx) => {
      ran = true;
      return upsertUser(ID, "a@omni.dev")(tx);
    });

    expect(user).toBeNull();
    expect(ran).toBe(false);
    expect(await db.select().from(userTable)).toEqual([]);
  });

  it("keeps a deleted account's user gone after its deletion", async () => {
    await upsertActiveUser(db, ID, upsertUser(ID, "a@omni.dev"));

    await db.transaction(async (tx) => {
      await recordDeletedIdentity(tx, ID);
      await tx.delete(userTable).where(eq(userTable.identityProviderId, ID));
    });

    const user = await upsertActiveUser(db, ID, upsertUser(ID, "a@omni.dev"));

    expect(user).toBeNull();
    expect(await db.select().from(userTable)).toEqual([]);
  });

  it("rolls back the upsert's writes when it throws", async () => {
    const attempt = upsertActiveUser(db, ID, async (tx) => {
      await upsertUser(ID, "a@omni.dev")(tx);
      throw new Error("later write failed");
    });

    await expect(attempt).rejects.toThrow("later write failed");
    expect(await db.select().from(userTable)).toEqual([]);
  });
});
