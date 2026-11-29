import { log } from "../util/log";

import type { AuthzProvider } from "./interface";

/** The single platform object that holds the Omni staff list in Warden */
const OMNI_PLATFORM_ID = "omni";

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
  /** Warden authz provider; null or undefined when Warden is not configured */
  authz: Pick<AuthzProvider, "checkPermission"> | null | undefined;
  /** Stable gate name, used only in logs (e.g. "aether.billing-mutation") */
  gate: string;
  /** Defaults to `shadow` */
  mode?: StaffGateMode;
};

type StaffCheckInput = {
  /** Gatekeeper user id of the caller (the Warden `user:<id>` subject) */
  userId: string | null | undefined;
  /**
   * The gate's legacy decision (today's rule). Returned as-is in shadow mode
   * and compared against the staff list
   */
  legacyAllowed: boolean;
  /** Defaults to `staff` */
  level?: StaffLevel;
};

type StaffGate = {
  readonly mode: StaffGateMode;
  /**
   * Whether the caller passes this gate. In shadow mode this resolves to
   * `legacyAllowed` immediately and compares in the background; in enforce
   * mode it resolves to the staff list answer, or false on any failure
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
 * Create a gate backed by the Omni staff list (`platform:omni#staff` and
 * `platform:omni#admin` in Warden). Never logs an email or other PII, only the
 * opaque user id
 */
const createStaffGate = ({
  authz,
  gate,
  mode = "shadow",
}: StaffGateConfig): StaffGate => {
  let warnedUnconfigured = false;

  const checkList = async (
    userId: string,
    level: StaffLevel,
  ): Promise<boolean> => {
    if (!authz) throw new Error("staff list unavailable: authz not configured");
    return authz.checkPermission(userId, "platform", OMNI_PLATFORM_ID, level);
  };

  const compare = async (
    userId: string | null | undefined,
    legacyAllowed: boolean,
    level: StaffLevel,
  ): Promise<void> => {
    // No caller identity means the staff list cannot admit them
    if (!userId) {
      if (legacyAllowed) {
        log("warn", "staff", "staff list mismatch", {
          gate,
          level,
          userId: null,
          legacy: true,
          staff: false,
        });
      }
      return;
    }

    if (!authz) {
      // Say so once per gate rather than on every request
      if (!warnedUnconfigured) {
        warnedUnconfigured = true;
        log(
          "warn",
          "staff",
          "staff list shadow check skipped: authz not configured",
          { gate },
        );
      }
      return;
    }

    try {
      const staff = await checkList(userId, level);
      if (staff !== legacyAllowed) {
        log("warn", "staff", "staff list mismatch", {
          gate,
          level,
          userId,
          legacy: legacyAllowed,
          staff,
        });
      }
    } catch (err) {
      log("warn", "staff", "staff list shadow check failed", {
        gate,
        level,
        userId,
        legacy: legacyAllowed,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const isStaff = async ({
    userId,
    legacyAllowed,
    level = "staff",
  }: StaffCheckInput): Promise<boolean> => {
    if (mode === "shadow") {
      // Background compare so shadow mode never adds latency or failure modes
      void compare(userId, legacyAllowed, level);
      return legacyAllowed;
    }

    if (!userId) return false;

    try {
      return await checkList(userId, level);
    } catch (err) {
      // Fail closed: an unreachable or unconfigured staff list admits no one
      log("error", "staff", "staff list check failed", {
        gate,
        level,
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  };

  return { mode, isStaff };
};

export type {
  StaffCheckInput,
  StaffGate,
  StaffGateConfig,
  StaffGateMode,
  StaffLevel,
};
export { OMNI_PLATFORM_ID, createStaffGate, staffGateModeFromEnv };
