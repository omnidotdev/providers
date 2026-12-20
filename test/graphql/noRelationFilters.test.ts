import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema, printSchema } from "graphql";
import { Pool } from "pg";
import { makeSchema } from "postgraphile";
import { makePgService } from "postgraphile/adaptors/pg";
import { grafast } from "postgraphile/grafast";
import { PostGraphileAmberPreset } from "postgraphile/presets/amber";
import { PostGraphileConnectionFilterPreset } from "postgraphile-plugin-connection-filter";

import {
  NoRelationFiltersPlugin,
  createNoRelationFiltersPlugin,
} from "../../src/graphql/noRelationFilters";
import {
  assertNoUnlistedRelationFilters,
  auditRelationFilters,
  findRelationFilters,
} from "../../src/graphql-surface/relationFilters";

import type { GraphQLSchema } from "graphql";

/**
 * Covers every relation shape the connection filter plugin filters on:
 * forward (`Post.author`), backward many (`Person.postsByAuthorId`) and
 * backward unique (`Person.profileByPersonId`)
 */
const DDL = `
  create table person (id int primary key, name text not null);
  create table profile (
    id int primary key,
    person_id int not null unique references person (id),
    bio text not null
  );
  create table post (
    id int primary key,
    author_id int references person (id),
    title text not null,
    draft text not null
  );
  create index on person (name);
  create index on post (author_id);
  create index on post (title);
  create index on post (draft);
  insert into person values (1, 'Ada'), (2, 'Grace');
  insert into profile values (1, 1, 'ada bio');
  insert into post values (10, 1, 'hello', 'secret-a'), (11, 2, 'world', 'secret-b');
`;

const ALL_EDGES = [
  "Person.postsByAuthorId",
  "Person.profileByPersonId",
  "Post.personByAuthorId",
  "Profile.personByPersonId",
];

let dir: string;
let server: ReturnType<typeof Bun.spawn> | undefined;
let pool: Pool;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "providers-pglite-"));
  server = Bun.spawn(
    [
      process.execPath,
      join(import.meta.dir, "support/pgliteServer.ts"),
      join(dir, ".s.PGSQL.5432"),
    ],
    { stdout: "pipe", stderr: "inherit" },
  );

  const reader = (server.stdout as ReadableStream<Uint8Array>).getReader();
  const { value } = await reader.read();

  reader.releaseLock();

  if (!new TextDecoder().decode(value).includes("ready"))
    throw new Error("PGlite server did not start");

  pool = new Pool({ host: dir, port: 5432, user: "postgres", max: 1 });
  await pool.query(DDL);
}, 30_000);

afterAll(async () => {
  await pool?.end();
  server?.kill();
  await server?.exited;
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const build = async (plugins: GraphileConfig.Plugin[]) => {
  const preset: GraphileConfig.Preset = {
    extends: [PostGraphileAmberPreset, PostGraphileConnectionFilterPreset],
    plugins,
    pgServices: [makePgService({ pool, schemas: ["public"] })],
  };

  return makeSchema(preset);
};

/** Round-trip through SDL, the way a repo's committed `schema.graphql` is read */
const sdl = (schema: GraphQLSchema) => buildSchema(printSchema(schema));

describe("relation filters without the plugin", () => {
  it("exposes every relation edge, which the CI helper rejects", async () => {
    const { schema } = await build([]);
    const edges = findRelationFilters(sdl(schema));

    expect(edges.map((edge) => edge.key)).toEqual(ALL_EDGES);
    expect(edges.find((edge) => edge.key === "Person.postsByAuthorId")).toEqual(
      {
        key: "Person.postsByAuthorId",
        type: "Person",
        field: "postsByAuthorId",
        target: "Post",
        many: true,
        fields: ["postsByAuthorId", "postsByAuthorIdExist"],
      },
    );
    expect(edges.find((edge) => edge.key === "Post.personByAuthorId")).toEqual({
      key: "Post.personByAuthorId",
      type: "Post",
      field: "personByAuthorId",
      target: "Person",
      many: false,
      fields: ["personByAuthorId", "personByAuthorIdExists"],
    });
    expect(() => assertNoUnlistedRelationFilters(sdl(schema))).toThrow(
      /\+ Person\.postsByAuthorId -> \[Post\]/,
    );
  });
});

describe("NoRelationFiltersPlugin", () => {
  it("removes every relation filter and keeps column filters", async () => {
    const { schema } = await build([NoRelationFiltersPlugin]);
    const printed = sdl(schema);

    expect(findRelationFilters(printed)).toEqual([]);
    expect(() => assertNoUnlistedRelationFilters(printed)).not.toThrow();

    const personFilter = printed.getType("PersonFilter");
    const fields = Object.keys(
      (personFilter as unknown as { getFields: () => object }).getFields(),
    );

    expect(fields).toEqual(
      expect.arrayContaining(["rowId", "name", "and", "or", "not"]),
    );
    expect(fields).not.toContain("postsByAuthorId");
    expect(fields).not.toContain("postsByAuthorIdExist");
    expect(fields).not.toContain("profileByPersonId");
  });

  it("rejects a relation filter in a query", async () => {
    const { schema, resolvedPreset } = await build([NoRelationFiltersPlugin]);
    const result = (await grafast({
      schema,
      resolvedPreset,
      requestContext: {},
      source: `{ allPeople(filter: { postsByAuthorId: { some: { draft: { startsWith: "secret" } } } }) { nodes { rowId } } }`,
    })) as { errors?: { message: string }[] };

    expect(result.errors?.[0]?.message).toContain(
      'Field "postsByAuthorId" is not defined by type "PersonFilter"',
    );
  });
});

describe("createNoRelationFiltersPlugin whitelist", () => {
  const whitelist = {
    "Person.postsByAuthorId":
      "test fixture: people and posts share one visibility rule",
    "Post.personByAuthorId":
      "test fixture: people and posts share one visibility rule",
  };

  it("keeps only the whitelisted edges", async () => {
    const { schema } = await build([
      createNoRelationFiltersPlugin({ whitelist }),
    ]);
    const printed = sdl(schema);

    expect(findRelationFilters(printed).map((edge) => edge.key)).toEqual([
      "Person.postsByAuthorId",
      "Post.personByAuthorId",
    ]);
    expect(() =>
      assertNoUnlistedRelationFilters(printed, whitelist),
    ).not.toThrow();
  });

  it("runs a whitelisted backward and forward filter", async () => {
    const { schema, resolvedPreset } = await build([
      createNoRelationFiltersPlugin({ whitelist }),
    ]);
    const run = async (source: string) =>
      (await grafast({
        schema,
        resolvedPreset,
        requestContext: {},
        source,
      })) as {
        errors?: unknown[];
        data?: Record<string, { nodes: { rowId: number }[] }>;
      };

    const backward = await run(
      `{ allPeople(filter: { postsByAuthorId: { some: { title: { equalTo: "world" } } } }) { nodes { rowId } } }`,
    );

    expect(backward.errors).toBeUndefined();
    expect(backward.data?.allPeople?.nodes).toEqual([{ rowId: 2 }]);

    const forward = await run(
      `{ allPosts(filter: { personByAuthorId: { name: { equalTo: "Ada" } } }) { nodes { rowId } } }`,
    );

    expect(forward.errors).toBeUndefined();
    expect(forward.data?.allPosts?.nodes).toEqual([{ rowId: 10 }]);

    const exists = await run(
      `{ allPeople(filter: { postsByAuthorIdExist: true }) { nodes { rowId } } }`,
    );

    expect(exists.errors).toBeUndefined();
    expect(exists.data?.allPeople?.nodes).toEqual([{ rowId: 1 }, { rowId: 2 }]);
  });

  it("fails the CI helper when a new edge is not whitelisted", async () => {
    const { schema } = await build([
      createNoRelationFiltersPlugin({
        whitelist: {
          ...whitelist,
          "Person.profileByPersonId": "test fixture",
        },
      }),
    ]);
    const printed = sdl(schema);

    expect(() => assertNoUnlistedRelationFilters(printed, whitelist)).toThrow(
      /\+ Person\.profileByPersonId -> Profile \(profileByPersonId, profileByPersonIdExists\)/,
    );
  });
});

describe("auditRelationFilters", () => {
  it("reports stale and reasonless whitelist entries", async () => {
    const { schema } = await build([
      createNoRelationFiltersPlugin({
        whitelist: { "Post.personByAuthorId": "x" },
      }),
    ]);

    expect(
      auditRelationFilters(sdl(schema), {
        "Post.personByAuthorId": " ",
        "Post.gone": "removed table",
      }).map(({ kind, key }) => ({ kind, key })),
    ).toEqual([
      { kind: "missing-reason", key: "Post.personByAuthorId" },
      { kind: "stale", key: "Post.gone" },
    ]);
  });
});
