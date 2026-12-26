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
import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";

import {
  DELETED_IDENTITY_LOCK_NAMESPACE,
  deletedIdentityHash,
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
