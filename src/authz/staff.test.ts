import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";

import { createStaffGate, staffGateModeFromEnv } from "./staff";

/** Let background shadow compares settle */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const authzReturning = (allowed: boolean) => ({
  checkPermission: mock(async () => allowed),
});

const authzThrowing = () => ({
  checkPermission: mock(async () => {
    throw new Error("unreachable");
  }),
});

let warn: ReturnType<typeof spyOn>;
let error: ReturnType<typeof spyOn>;

beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
  error = spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
  error.mockRestore();
});

describe("staffGateModeFromEnv", () => {
  it("enforces only on the exact value enforce", () => {
    expect(staffGateModeFromEnv("enforce")).toBe("enforce");
    expect(staffGateModeFromEnv(" ENFORCE ")).toBe("enforce");
    expect(staffGateModeFromEnv(undefined)).toBe("shadow");
    expect(staffGateModeFromEnv("")).toBe("shadow");
    expect(staffGateModeFromEnv("true")).toBe("shadow");
    expect(staffGateModeFromEnv("shadow")).toBe("shadow");
  });
});

describe("createStaffGate (shadow)", () => {
  it("treats a missing legacy decision as a deny", async () => {
    const gate = createStaffGate({ authz: authzReturning(true), gate: "g" });

    expect(await gate.isStaff({ userId: "u1" })).toBe(false);
  });

  it("returns the legacy decision and checks the platform staff relation", async () => {
    const authz = authzReturning(false);
    const gate = createStaffGate({ authz, gate: "test" });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      true,
    );
    await flush();

    expect(authz.checkPermission).toHaveBeenCalledWith(
      "u1",
      "platform",
      "omni",
      "staff",
    );
  });

  it("logs a mismatch without any email", async () => {
    const gate = createStaffGate({ authz: authzReturning(false), gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await flush();

    expect(warn).toHaveBeenCalledTimes(1);
    const entry = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(entry).toMatchObject({
      message: "staff list mismatch",
      gate: "g",
      userId: "u1",
      legacy: true,
      staff: false,
      staffLevel: "staff",
      level: "warn",
    });
    expect(JSON.stringify(entry)).not.toContain("@");
  });

  it("stays quiet when the two rules agree", async () => {
    const gate = createStaffGate({ authz: authzReturning(true), gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await flush();

    expect(warn).not.toHaveBeenCalled();
  });

  it("checks the admin relation when asked", async () => {
    const authz = authzReturning(true);
    const gate = createStaffGate({ authz, gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true, level: "admin" });
    await flush();

    expect(authz.checkPermission).toHaveBeenCalledWith(
      "u1",
      "platform",
      "omni",
      "admin",
    );
  });

  it("keeps the legacy decision when Warden fails", async () => {
    const gate = createStaffGate({ authz: authzThrowing(), gate: "g" });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: false })).toBe(
      false,
    );
    expect(await gate.isStaff({ userId: "u2", legacyAllowed: true })).toBe(
      true,
    );
  });

  it("flags a legacy admit with no user id", async () => {
    const gate = createStaffGate({ authz: authzReturning(true), gate: "g" });

    expect(await gate.isStaff({ userId: null, legacyAllowed: true })).toBe(
      true,
    );
    await flush();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("never waits on Warden", async () => {
    const gate = createStaffGate({
      authz: { checkPermission: () => new Promise<boolean>(() => {}) },
      gate: "g",
    });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      true,
    );
  });

  it("logs a failed shadow check once per user", async () => {
    const gate = createStaffGate({ authz: authzThrowing(), gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await flush();

    expect(warn).toHaveBeenCalledTimes(1);
    const entry = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(entry.message).toBe("staff list shadow check failed");
  });

  it("logs a repeated mismatch once", async () => {
    const gate = createStaffGate({ authz: authzReturning(false), gate: "g" });

    for (let i = 0; i < 3; i++) {
      await gate.isStaff({ userId: "u1", legacyAllowed: true });
      await flush();
    }

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("treats an unknown mode as shadow", async () => {
    const gate = createStaffGate({
      authz: authzReturning(false),
      gate: "g",
      mode: "Enforce" as never,
    });

    expect(gate.mode).toBe("shadow");
    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      true,
    );
  });

  it("is unconfigured without an apiUrl or provider", async () => {
    const gate = createStaffGate({ gate: "g" });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      true,
    );
    await flush();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("warns once when authz is not configured", async () => {
    const gate = createStaffGate({ authz: null, gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await gate.isStaff({ userId: "u2", legacyAllowed: false });
    await flush();

    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("createStaffGate (enforce)", () => {
  it("returns the staff list answer, ignoring the legacy decision", async () => {
    const yes = createStaffGate({
      authz: authzReturning(true),
      gate: "g",
      mode: "enforce",
    });
    const no = createStaffGate({
      authz: authzReturning(false),
      gate: "g",
      mode: "enforce",
    });

    expect(await yes.isStaff({ userId: "u1", legacyAllowed: false })).toBe(
      true,
    );
    expect(await no.isStaff({ userId: "u1", legacyAllowed: true })).toBe(false);
  });

  it("decides from the staff list alone when no legacy decision is given", async () => {
    const gate = createStaffGate({
      authz: authzReturning(true),
      gate: "g",
      mode: "enforce",
    });

    expect(await gate.isStaff({ userId: "u1" })).toBe(true);
  });

  it("fails closed when Warden is unreachable", async () => {
    const gate = createStaffGate({
      authz: authzThrowing(),
      gate: "g",
      mode: "enforce",
    });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      false,
    );
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("checks the admin relation when asked", async () => {
    const authz = authzReturning(true);
    const gate = createStaffGate({ authz, gate: "g", mode: "enforce" });

    expect(
      await gate.isStaff({
        userId: "u1",
        legacyAllowed: false,
        level: "admin",
      }),
    ).toBe(true);
    expect(authz.checkPermission).toHaveBeenCalledWith(
      "u1",
      "platform",
      "omni",
      "admin",
    );
  });

  it("denies a malformed provider answer", async () => {
    const gate = createStaffGate({
      authz: { checkPermission: async () => "false" as unknown as boolean },
      gate: "g",
      mode: "enforce",
    });

    expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
      false,
    );
  });

  it("fails closed against a real provider when Warden errors", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = mock(
      async () => new Response("bad", { status: 500 }),
    ) as unknown as typeof fetch;
    try {
      const gate = createStaffGate({
        apiUrl: "http://warden.test",
        serviceKey: "k",
        gate: "g",
        mode: "enforce",
      });

      expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
        false,
      );
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("asks a real provider about platform:omni", async () => {
    const realFetch = globalThis.fetch;
    const fetchMock = mock(
      async () => new Response(JSON.stringify({ allowed: true })),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      const gate = createStaffGate({
        apiUrl: "http://warden.test",
        serviceKey: "k",
        gate: "g",
        mode: "enforce",
      });

      expect(await gate.isStaff({ userId: "u1", legacyAllowed: false })).toBe(
        true,
      );
      const [url, init] = fetchMock.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe("http://warden.test/check");
      expect(JSON.parse(String(init.body))).toEqual({
        user: "user:u1",
        relation: "staff",
        object: "platform:omni",
        context: { current_time: expect.any(String) },
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("denies a caller with no user id without calling Warden", async () => {
    const authz = authzReturning(true);
    const gate = createStaffGate({ authz, gate: "g", mode: "enforce" });

    expect(await gate.isStaff({ userId: undefined, legacyAllowed: true })).toBe(
      false,
    );
    expect(authz.checkPermission).not.toHaveBeenCalled();
  });
});

describe("createStaffGate (configuration)", () => {
  /** The `staff list not configured` error lines logged so far */
  const configErrors = (): Record<string, unknown>[] =>
    (error.mock.calls as unknown[][])
      .map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)
      .filter((entry) => entry.message === "staff list not configured");

  it("flags a missing apiUrl", () => {
    const gate = createStaffGate({ serviceKey: "secret-key", gate: "g" });

    expect(gate.configured).toBe(false);
    expect(configErrors()).toEqual([
      expect.objectContaining({
        level: "error",
        module: "staff",
        gate: "g",
        missing: ["apiUrl"],
      }),
    ]);
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret-key");
  });

  it("flags an empty serviceKey", () => {
    const gate = createStaffGate({
      apiUrl: "http://warden.test",
      serviceKey: "",
      gate: "g",
    });

    expect(gate.configured).toBe(false);
    expect(configErrors()).toEqual([
      expect.objectContaining({ gate: "g", missing: ["serviceKey"] }),
    ]);
    expect(JSON.stringify(error.mock.calls)).not.toContain("warden.test");
  });

  it("flags a whitespace serviceKey", () => {
    const gate = createStaffGate({
      apiUrl: "http://warden.test",
      serviceKey: "  \n",
      gate: "g",
    });

    expect(gate.configured).toBe(false);
    expect(configErrors()).toEqual([
      expect.objectContaining({ missing: ["serviceKey"] }),
    ]);
  });

  it("names every missing setting", () => {
    createStaffGate({ gate: "g" });

    expect(configErrors()).toEqual([
      expect.objectContaining({ missing: ["apiUrl", "serviceKey"] }),
    ]);
  });

  it("logs once at creation, not per check", async () => {
    const gate = createStaffGate({ gate: "g" });

    await gate.isStaff({ userId: "u1", legacyAllowed: true });
    await gate.isStaff({ userId: "u2", legacyAllowed: false });
    await flush();

    expect(configErrors()).toHaveLength(1);
  });

  it("counts an authz override as configured", () => {
    const gate = createStaffGate({ authz: authzReturning(true), gate: "g" });

    expect(gate.configured).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it("counts an apiUrl with a service key as configured", () => {
    const gate = createStaffGate({
      apiUrl: "http://warden.test",
      serviceKey: "k",
      gate: "g",
      mode: "enforce",
    });

    expect(gate.configured).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it("refuses to create an unconfigured enforce gate", () => {
    const create = () =>
      createStaffGate({
        apiUrl: "http://warden.test",
        serviceKey: " ",
        gate: "thrivestream.staff-approval",
        mode: "enforce",
      });

    expect(create).toThrow(
      'staff gate "thrivestream.staff-approval" is in enforce mode but the staff list is not configured (missing: serviceKey)',
    );
    expect(configErrors()).toHaveLength(1);
  });

  it("refuses a null authz override in enforce mode", () => {
    expect(() =>
      createStaffGate({ authz: null, gate: "g", mode: "enforce" }),
    ).toThrow("missing: authz");
  });

  it("keeps an unconfigured shadow gate on the legacy decision", async () => {
    const fetchMock = mock(async () => new Response("{}"));
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      const gate = createStaffGate({
        apiUrl: "http://warden.test",
        serviceKey: "",
        gate: "g",
      });

      expect(gate.mode).toBe("shadow");
      expect(await gate.isStaff({ userId: "u1", legacyAllowed: true })).toBe(
        true,
      );
      expect(await gate.isStaff({ userId: "u2", legacyAllowed: false })).toBe(
        false,
      );
      await flush();

      // Never calls Warden with a blank key
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
