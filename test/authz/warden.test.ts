import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";

import {
  WARDEN_RELATIONS,
  WARDEN_SHAREABLE_TYPES,
  WARDEN_SHARE_RELATIONS,
} from "../../src/authz";
import { WardenAuthzProvider } from "../../src/authz/warden";

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
};

const calls: Call[] = [];
let respond: (call: Call) => Response;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const originalFetch = globalThis.fetch;

globalThis.fetch = mock(async (url: string, init?: RequestInit) => {
  const call: Call = {
    url,
    method: init?.method ?? "GET",
    headers: Object.fromEntries(new Headers(init?.headers).entries()),
    body: init?.body ? JSON.parse(init.body as string) : null,
  };
  calls.push(call);
  return respond(call);
}) as unknown as typeof fetch;

afterAll(() => {
  globalThis.fetch = originalFetch;
});

const API = "https://warden.test";

const serviceProvider = () =>
  new WardenAuthzProvider({ apiUrl: API, serviceKey: "service-key" });

const keylessProvider = () => new WardenAuthzProvider({ apiUrl: API });

/** Whether a value is an ISO time within a second of now */
const isCurrentTime = (value: unknown) =>
  typeof value === "string" &&
  new Date(value).toISOString() === value &&
  Math.abs(Date.parse(value) - Date.now()) < 1000;

let info: ReturnType<typeof spyOn>;
let error: ReturnType<typeof spyOn>;

beforeEach(() => {
  calls.length = 0;
  respond = () => json({ allowed: true });
  info = spyOn(console, "info").mockImplementation(() => {});
  error = spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  info.mockRestore();
  error.mockRestore();
});

describe("share contract", () => {
  it("lists keystone_site with its share roles", () => {
    expect([...WARDEN_RELATIONS.keystone_site].sort()).toEqual([
      "admin",
      "editor",
      "viewer",
    ]);
    expect(WARDEN_SHAREABLE_TYPES).toEqual(["keystone_site"]);
    expect(WARDEN_SHARE_RELATIONS).toEqual(["admin", "editor", "viewer"]);
  });
});

describe("checkPermission", () => {
  it("sends the current time so expiring grants evaluate", async () => {
    await serviceProvider().checkPermission(
      "u1",
      "keystone_site",
      "site-1",
      "viewer",
    );

    expect(calls[0].url).toBe(`${API}/check`);
    expect(calls[0].body).toMatchObject({
      user: "user:u1",
      relation: "viewer",
      object: "keystone_site:site-1",
    });
    expect(
      isCurrentTime(
        (calls[0].body?.context as { current_time?: string })?.current_time,
      ),
    ).toBe(true);
  });

  it("sends the current time with every check in a batch", async () => {
    respond = () => json({ results: [{ allowed: true }, { allowed: false }] });

    await serviceProvider().checkPermissionsBatch([
      {
        userId: "u1",
        resourceType: "keystone_site",
        resourceId: "a",
        permission: "editor",
      },
      {
        userId: "u1",
        resourceType: "organization",
        resourceId: "o",
        permission: "member",
      },
    ]);

    const checks = calls[0].body?.checks as Array<{
      context?: { current_time?: string };
    }>;
    expect(checks).toHaveLength(2);
    for (const check of checks) {
      expect(isCurrentTime(check.context?.current_time)).toBe(true);
    }
  });
});

describe("listObjects", () => {
  it("returns the ids of the resources a user holds the relation on", async () => {
    respond = () => json({ ids: ["site-1", "site-2"] });

    const ids = await serviceProvider().listObjects(
      "u1",
      "keystone_site",
      "viewer",
    );

    expect(ids).toEqual(["site-1", "site-2"]);
    expect(calls[0]).toMatchObject({
      url: `${API}/list-objects`,
      method: "POST",
      headers: { "x-service-key": "service-key" },
      body: { user: "user:u1", relation: "viewer", type: "keystone_site" },
    });
    expect(
      isCurrentTime(
        (calls[0].body?.context as { current_time?: string })?.current_time,
      ),
    ).toBe(true);
  });

  it("sends the user's token when there is no service key", async () => {
    respond = () => json({ ids: [] });

    await keylessProvider().listObjects(
      "u1",
      "keystone_site",
      "viewer",
      "user-token",
    );

    expect(calls[0].headers.authorization).toBe("Bearer user-token");
    expect(calls[0].headers["x-service-key"]).toBeUndefined();
  });

  it("throws when Warden refuses, so a caller never shows a partial list", async () => {
    respond = () => json({ error: "Forbidden" }, 403);

    expect(
      serviceProvider().listObjects("u1", "keystone_site", "viewer"),
    ).rejects.toThrow("403");
  });
});

describe("grantShare", () => {
  it("grants with the user's token, never the service key", async () => {
    respond = () =>
      json({
        success: true,
        grant: { user: "user:u2", relation: "editor", expiresAt: null },
      });

    const result = await serviceProvider().grantShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "editor",
    });

    expect(result).toEqual({
      success: true,
      grant: { userId: "u2", relation: "editor", expiresAt: null },
    });
    expect(calls[0]).toMatchObject({
      url: `${API}/shares`,
      method: "POST",
      headers: { authorization: "Bearer admin-token" },
      body: {
        object: "keystone_site:site-1",
        user: "user:u2",
        relation: "editor",
      },
    });
    expect(calls[0].headers["x-service-key"]).toBeUndefined();
  });

  it("sends an expiry as an ISO time", async () => {
    respond = () =>
      json({
        success: true,
        grant: {
          user: "user:u2",
          relation: "viewer",
          expiresAt: "2026-12-19T10:00:00.000Z",
        },
      });

    const result = await serviceProvider().grantShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "viewer",
      expiresAt: new Date("2026-12-19T10:00:00.000Z"),
    });

    expect(calls[0].body?.expiresAt).toBe("2026-12-19T10:00:00.000Z");
    expect(result).toEqual({
      success: true,
      grant: {
        userId: "u2",
        relation: "viewer",
        expiresAt: "2026-12-19T10:00:00.000Z",
      },
    });
  });

  it("reports a refusal with its status", async () => {
    respond = () =>
      json(
        {
          error: "Forbidden",
          message:
            "Only an admin of this object can manage who it is shared with",
        },
        403,
      );

    const result = await serviceProvider().grantShare({
      accessToken: "editor-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "admin",
    });

    expect(result).toEqual({
      success: false,
      status: 403,
      error: "Only an admin of this object can manage who it is shared with",
    });
  });

  it("reports an unreachable Warden without throwing", async () => {
    respond = () => {
      throw new Error("connection refused");
    };

    const result = await serviceProvider().grantShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "viewer",
    });

    expect(result).toEqual({ success: false, error: "connection refused" });
  });

  it("drops the grantee's cached answers for the resource", async () => {
    const provider = serviceProvider();
    respond = () => json({ allowed: false });
    await provider.checkPermission("u2", "keystone_site", "site-1", "viewer");

    respond = () =>
      json({
        success: true,
        grant: { user: "user:u2", relation: "viewer", expiresAt: null },
      });
    await provider.grantShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "viewer",
    });

    respond = () => json({ allowed: true });
    expect(
      await provider.checkPermission("u2", "keystone_site", "site-1", "viewer"),
    ).toBe(true);
  });
});

describe("revokeShare", () => {
  it("revokes with the user's token", async () => {
    respond = () => json({ success: true, revoked: 1 });

    const result = await serviceProvider().revokeShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
    });

    expect(result).toEqual({ success: true, revoked: 1 });
    expect(calls[0]).toMatchObject({
      url: `${API}/shares`,
      method: "DELETE",
      headers: { authorization: "Bearer admin-token" },
      body: { object: "keystone_site:site-1", user: "user:u2" },
    });
  });

  it("names the role to remove when one is given", async () => {
    respond = () => json({ success: true, revoked: 1 });

    await serviceProvider().revokeShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
      relation: "admin",
    });

    expect(calls[0].body?.relation).toBe("admin");
  });

  it("drops the grantee's cached answers for the resource", async () => {
    const provider = serviceProvider();
    respond = () => json({ allowed: true });
    await provider.checkPermission("u2", "keystone_site", "site-1", "editor");

    respond = () => json({ success: true, revoked: 1 });
    await provider.revokeShare({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
      userId: "u2",
    });

    respond = () => json({ allowed: false });
    expect(
      await provider.checkPermission("u2", "keystone_site", "site-1", "editor"),
    ).toBe(false);
  });
});

describe("listShares", () => {
  it("lists the direct grants with the user's token", async () => {
    respond = () =>
      json({
        grants: [
          { user: "user:u2", relation: "editor", expiresAt: null },
          {
            user: "user:u3",
            relation: "viewer",
            expiresAt: "2026-12-19T10:00:00.000Z",
          },
        ],
      });

    const result = await serviceProvider().listShares({
      accessToken: "admin-token",
      resourceType: "keystone_site",
      resourceId: "site-1",
    });

    expect(result).toEqual({
      success: true,
      grants: [
        { userId: "u2", relation: "editor", expiresAt: null },
        {
          userId: "u3",
          relation: "viewer",
          expiresAt: "2026-12-19T10:00:00.000Z",
        },
      ],
    });
    expect(calls[0]).toMatchObject({
      url: `${API}/shares?object=keystone_site%3Asite-1`,
      method: "GET",
      headers: { authorization: "Bearer admin-token" },
    });
    expect(calls[0].headers["x-service-key"]).toBeUndefined();
  });

  it("acts for a verified user with the service key, sending no token", async () => {
    respond = () => json({ grants: [] });

    const result = await serviceProvider().listShares({
      actingUserId: "u1",
      resourceType: "keystone_site",
      resourceId: "site-1",
    });

    expect(result).toEqual({ success: true, grants: [] });
    expect(calls[0]).toMatchObject({
      url: `${API}/shares?object=keystone_site%3Asite-1`,
      method: "GET",
      headers: { "x-service-key": "service-key", "x-acting-user": "u1" },
    });
    expect(calls[0].headers.authorization).toBeUndefined();
  });

  it("refuses to act for a user without a service key, calling nothing", async () => {
    const result = await keylessProvider().listShares({
      actingUserId: "u1",
      resourceType: "keystone_site",
      resourceId: "site-1",
    });

    expect(result).toMatchObject({ success: false });
    expect(calls).toHaveLength(0);
  });

  it("reports a refusal with its status", async () => {
    respond = () => json({ error: "Forbidden", message: "Not an admin" }, 403);

    expect(
      await serviceProvider().listShares({
        accessToken: "viewer-token",
        resourceType: "keystone_site",
        resourceId: "site-1",
      }),
    ).toEqual({ success: false, status: 403, error: "Not an admin" });
  });
});
