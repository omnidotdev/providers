import { TtlCache } from "../util/cache";
import { log } from "../util/log";
import { WardenAuthzProvider } from "./warden";

import type { AuthzProvider } from "./interface";

/** The single platform object that holds the Omni staff list in Warden */
const OMNI_PLATFORM_ID = "omni";

/** How long one (gate, user, level, kind) shadow log line is suppressed */
const SHADOW_LOG_DEDUPE_MS = 10 * 60_000;

/**
 * Staff tier to check. `staff` is anyone on the Omni staff list; `admin` is the
 * super-admin subset (every admin is also staff in Warden's model)
 */
type StaffLevel = "staff" | "admin";

/**
 * How a gate uses the staff list.
 * - `shadow`: keep the gate's legacy decision, compare it to the staff list in
 *   the background, and log any difference. Never blocks or slows the request
 * - `enforce`: the staff list alone decides, failing closed when Warden is
 *   unreachable or unconfigured
 */
type StaffGateMode = "shadow" | "enforce";

type StaffGateConfig = {
  /** Stable gate name, used only in logs (e.g. "aether.billing-mutation") */
  gate: string;
  /**
   * Defaults to `shadow`. Only the exact value `enforce` enforces, so a bad
   * value never silently flips a gate
   */
  mode?: StaffGateMode;
  /**
   * Warden PDP URL. The gate builds its own provider from this (with its own
   * circuit breaker), so staff checks can never trip the breaker a service's
   * other permission checks share. Unset means Warden is not configured
   */
  apiUrl?: string;
  /** Warden service key, sent with `apiUrl` */
  serviceKey?: string;
  /**
   * Use this provider instead of building one from `apiUrl` (Warden itself,
   * which checks its own store, and tests)
   */
  authz?: Pick<AuthzProvider, "checkPermission"> | null;
};

type StaffCheckInput = {
  /**
   * Gatekeeper user id of the caller (the Warden `user:<id>` subject). Must
   * come from the verified token or session, never from request input
   */
  userId: string | null | undefined;
  /**
   * The gate's legacy decision (its pre-staff-list rule). Returned as-is in
   * shadow mode and compared against the staff list. Ignored in enforce mode;
   * a gate that has retired its legacy rule omits it (defaults to false)
   */
  legacyAllowed?: boolean;
  /** Defaults to `staff` */
  level?: StaffLevel;
};

type StaffGate = {
  readonly mode: StaffGateMode;
  /**
   * Whether the gate can reach a staff list: an `authz` provider was given, or
   * both `apiUrl` and a non-blank `serviceKey` were. An unconfigured gate is
   * logged as an error at creation and refuses creation in enforce mode
   */
  readonly configured: boolean;
  /**
   * Whether the caller passes this gate. In shadow mode this resolves to
   * `legacyAllowed` immediately and compares in the background; in enforce
   * mode it resolves to the staff list answer, or false on any failure.
   * Enforce answers are cached by the provider for up to 2 minutes, so a
   * removal from the list takes up to that long to apply
   */
  isStaff: (input: StaffCheckInput) => Promise<boolean>;
};

/**
 * Parse a gate mode from an env value. Only the exact value `enforce` (case
 * insensitive) enforces; anything else, including unset, is shadow
 */
const staffGateModeFromEnv = (value: string | undefined): StaffGateMode =>
  value?.trim().toLowerCase() === "enforce" ? "enforce" : "shadow";

/**
 * Settings that keep a gate from reaching the staff list, by name only (never
 * their values). Empty when the gate is configured
 */
const missingStaffListSettings = ({
  apiUrl,
  serviceKey,
  authz,
}: Pick<StaffGateConfig, "apiUrl" | "serviceKey" | "authz">): string[] => {
  if (authz !== undefined) return authz ? [] : ["authz"];

  const missing: string[] = [];
  if (!apiUrl?.trim()) missing.push("apiUrl");
  if (!serviceKey?.trim()) missing.push("serviceKey");
  return missing;
};

/**
 * Create a gate backed by the Omni staff list (`platform:omni#staff` and
 * `platform:omni#admin` in Warden). Never logs an email or other PII, only the
 * opaque user id.
 *
 * Create gates at module load: an unconfigured gate (no `authz` provider, and
 * no `apiUrl` or a blank `serviceKey`) logs a `staff list not configured`
 * error once, and in enforce mode throws so the service fails to boot instead
 * of silently denying every staff check
 * @throws When `mode` is `enforce` and the staff list is not configured
 */
const createStaffGate = ({
  gate,
  mode,
  apiUrl,
  serviceKey,
  authz: authzOverride,
}: StaffGateConfig): StaffGate => {
  const enforce = mode === "enforce";

  const missing = missingStaffListSettings({
    apiUrl,
    serviceKey,
    authz: authzOverride,
  });
  const configured = missing.length === 0;

  if (!configured) {
    // Names only, never values: these settings carry a secret
    log("error", "staff", "staff list not configured", { gate, missing });
    if (enforce) {
      throw new Error(
        `staff gate "${gate}" is in enforce mode but the staff list is not configured (missing: ${missing.join(", ")})`,
      );
    }
  }

  const authz: Pick<AuthzProvider, "checkPermission"> | null =
    authzOverride !== undefined
      ? authzOverride
      : configured && apiUrl && serviceKey
        ? new WardenAuthzProvider({
            apiUrl: apiUrl.trim(),
            serviceKey: serviceKey.trim(),
          })
        : null;

  // Shadow logs repeat for the same user on every request; say each once per
  // window so a known gap does not flood the logs
  const shadowLogged = new TtlCache<true>({
    defaultTtlMs: SHADOW_LOG_DEDUPE_MS,
  });
  const shadowLog = (key: string, message: string, data: object) => {
    if (shadowLogged.get(key) !== null) return;
    shadowLogged.set(key, true);
    log("warn", "staff", message, { gate, ...data });
  };

  const checkList = async (
    userId: string,
    level: StaffLevel,
  ): Promise<boolean> => {
    if (!authz) throw new Error("staff list unavailable: authz not configured");
    const allowed = await authz.checkPermission(
      userId,
      "platform",
      OMNI_PLATFORM_ID,
      level,
    );
    // Only a real `true` admits; a malformed answer is a deny
    return allowed === true;
  };

  const compare = async (
    userId: string | null | undefined,
    legacyAllowed: boolean,
    level: StaffLevel,
  ): Promise<void> => {
    if (!authz) {
      shadowLog("unconfigured", "staff list shadow check skipped", {
        reason: "authz not configured",
      });
      return;
    }

    // No caller identity means the staff list cannot admit them
    if (!userId) {
      if (legacyAllowed) {
        shadowLog(`mismatch:none:${level}`, "staff list mismatch", {
          staffLevel: level,
          userId: null,
          legacy: true,
          staff: false,
        });
      }
      return;
    }

    let staff: boolean;
    try {
      staff = await checkList(userId, level);
    } catch (err) {
      shadowLog(`failed:${userId}:${level}`, "staff list shadow check failed", {
        staffLevel: level,
        userId,
        legacy: legacyAllowed,
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    if (staff !== legacyAllowed) {
      shadowLog(
        `mismatch:${userId}:${level}:${legacyAllowed}`,
        "staff list mismatch",
        { staffLevel: level, userId, legacy: legacyAllowed, staff },
      );
    }
  };

  const isStaff = async ({
    userId,
    legacyAllowed = false,
    level = "staff",
  }: StaffCheckInput): Promise<boolean> => {
    if (!enforce) {
      // Background compare so shadow mode never adds latency or failure modes
      compare(userId, legacyAllowed, level).catch(() => {});
      return legacyAllowed;
    }

    if (!userId) return false;

    try {
      return await checkList(userId, level);
    } catch (err) {
      // Fail closed: an unreachable or unconfigured staff list admits no one
      log("error", "staff", "staff list check failed", {
        gate,
        staffLevel: level,
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  };

  return { mode: enforce ? "enforce" : "shadow", configured, isStaff };
};

export type {
  StaffCheckInput,
  StaffGate,
  StaffGateConfig,
  StaffGateMode,
  StaffLevel,
};
export { OMNI_PLATFORM_ID, createStaffGate, staffGateModeFromEnv };
