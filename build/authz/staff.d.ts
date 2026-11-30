import type { AuthzProvider } from "./interface";
/** The single platform object that holds the Omni staff list in Warden */
declare const OMNI_PLATFORM_ID = "omni";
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
declare const staffGateModeFromEnv: (value: string | undefined) => StaffGateMode;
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
declare const createStaffGate: ({ gate, mode, apiUrl, serviceKey, authz: authzOverride, }: StaffGateConfig) => StaffGate;
export type { StaffCheckInput, StaffGate, StaffGateConfig, StaffGateMode, StaffLevel, };
export { OMNI_PLATFORM_ID, createStaffGate, staffGateModeFromEnv };
