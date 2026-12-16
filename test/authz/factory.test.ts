import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";

import { createAuthzProvider } from "../../src/authz";
import { WardenAuthzProvider } from "../../src/authz/warden";

import type { Mock } from "bun:test";

let warn: Mock<typeof console.warn>;

beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

const share = {
  resourceType: "keystone_site",
  resourceId: "site-1",
  actingUserId: "user-1",
} as const;

describe("createAuthzProvider", () => {
  it("should create a Warden provider when apiUrl is set", () => {
    const provider = createAuthzProvider({ apiUrl: "https://warden.test" });

    expect(provider).toBeInstanceOf(WardenAuthzProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should not throw when apiUrl is missing", () => {
    expect(() => createAuthzProvider({})).not.toThrow();
    expect(() => createAuthzProvider({ apiUrl: "" })).not.toThrow();
  });

  it("should warn once without the URL value when apiUrl is missing", () => {
    createAuthzProvider({ serviceKey: "secret-service-key" });

    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("not set");
    expect(message).toContain("disabled");
    expect(message).not.toContain("secret-service-key");
  });

  describe("when apiUrl is missing", () => {
    const provider = () => createAuthzProvider({});

    it("should deny every permission check", async () => {
      const p = provider();

      expect(
        await p.checkPermission("user-1", "organization", "org-1", "owner"),
      ).toBe(false);
      expect(
        await p.checkPermission("user-1", "platform", "omni", "admin"),
      ).toBe(false);
    });

    it("should not cache a denial as a grant", async () => {
      const p = provider();
      const cache = new Map<string, boolean>([
        ["user-1:organization:org-1:owner", true],
      ]);

      expect(
        await p.checkPermission(
          "user-1",
          "organization",
          "org-1",
          "owner",
          cache,
        ),
      ).toBe(false);
    });

    it("should deny every batch permission check", async () => {
      const results = await provider().checkPermissionsBatch?.([
        {
          userId: "user-1",
          resourceType: "organization",
          resourceId: "org-1",
          permission: "admin",
        },
        {
          userId: "user-2",
          resourceType: "project",
          resourceId: "proj-1",
          permission: "viewer",
        },
      ]);

      expect(results).toHaveLength(2);
      expect(results?.every((r) => r.allowed === false)).toBe(true);
      expect(results?.[1]?.resourceId).toBe("proj-1");
    });

    it("should refuse to list objects rather than return a partial list", async () => {
      await expect(
        provider().listObjects?.("user-1", "keystone_site", "viewer"),
      ).rejects.toThrow();
    });

    it("should fail tuple writes and deletes", async () => {
      const tuples = [
        { user: "user:user-1", relation: "owner", object: "organization:o" },
      ];
      const p = provider();

      const written = await p.writeTuples?.(tuples);
      const deleted = await p.deleteTuples?.(tuples);

      expect(written?.success).toBe(false);
      expect(deleted?.success).toBe(false);
      if (written && !written.success) expect(written.error).toBeTruthy();
    });

    it("should fail every share operation", async () => {
      const p = provider();

      const granted = await p.grantShare?.({
        ...share,
        userId: "user-2",
        relation: "viewer",
      });
      const revoked = await p.revokeShare?.({ ...share, userId: "user-2" });
      const listed = await p.listShares?.(share);

      expect(granted?.success).toBe(false);
      expect(revoked?.success).toBe(false);
      expect(listed?.success).toBe(false);
      if (granted && !granted.success) expect(granted.error).toBeTruthy();
    });

    it("should report itself unhealthy", async () => {
      const health = await provider().healthCheck?.();

      expect(health?.healthy).toBe(false);
    });
  });
});
