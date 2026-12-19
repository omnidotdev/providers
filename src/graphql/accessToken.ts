import {
  createRemoteJWKSet,
  decodeJwt,
  decodeProtectedHeader,
  jwtVerify,
} from "jose";

import {
  hasAcceptedAudience,
  hasScopeClaim,
  isAccessTokenType,
  isTokenFault,
  isUnknownSigningKey,
  normalizeIdentifier,
  toAlgorithmList,
  toAudienceList,
} from "../auth/accessTokenChecks";
import { AuthenticationError, createAuthQueryClient } from "./authentication";

import type { QueryClient } from "@tanstack/query-core";
import type { JWTPayload, JWTVerifyGetKey } from "jose";
import type { UserInfoClaims } from "../auth/types";

type AccessTokenVerifierConfig = {
  /**
   * Base URL of the identity provider (e.g. https://identity.omni.dev). Also
   * the expected issuer unless `issuer` is set
   */
  authBaseUrl: string;
  /** Expected `iss` claim of a JWT access token (defaults to `authBaseUrl`) */
  issuer?: string;
  /**
   * Audiences this API accepts on a JWT access token: its registered RFC 8707
   * resource(s), e.g. `https://api.example.omni.dev`. A JWT whose `aud` names
   * none of them is refused, which refuses ID tokens (their `aud` is an OAuth
   * client id) and access tokens minted for another API. Unset or empty means
   * the API has no registered resource: every JWT is refused and only opaque
   * access tokens (validated by userinfo) are accepted. A string may list
   * several, separated by commas (an `AUTH_AUDIENCE` env value as is)
   */
  audience?: string | readonly string[];
  /**
   * JWS algorithms a JWT access token may be signed with (defaults to
   * `["EdDSA"]`, the only one Gatekeeper uses)
   */
  algorithms?: readonly string[];
  /** Userinfo endpoint (defaults to `${authBaseUrl}/oauth2/userinfo`) */
  userinfoUrl?: string;
  /** JWKS endpoint (defaults to `${authBaseUrl}/jwks`) */
  jwksUrl?: string;
  /**
   * Query client holding the userinfo cache (defaults to a new
   * `createAuthQueryClient()`, claims reused for at most 30 seconds). Pass the
   * one `createGetOrganizationClaimsFromCache` reads from to share the cache
   */
  queryClient?: QueryClient;
  /** Key set override (tests, or a key set the caller already holds) */
  jwks?: JWTVerifyGetKey;
  /** Fetch override (tests) */
  fetch?: typeof fetch;
  /**
   * The API's own first-party OAuth client ids (`AUTH_CLIENT_IDS`; a string is
   * split on commas). An opaque access token is accepted only when userinfo
   * names one of them as its issuing client (`azp`), which refuses another
   * product's token and a self-registered client's token. Gatekeeper sends
   * `azp` from gatekeeper-app-omni#307 on; before that deploy, `enforce` mode
   * refuses every opaque token. Unset or empty means no client: `enforce`
   * refuses every opaque token, unless `opaqueClients` is `"any"`
   */
  clientIds?: string | readonly string[];
  /**
   * `"any"` accepts an opaque access token from any client when `clientIds`
   * is empty, for an API with no sign-in client of its own whose callers
   * still send opaque tokens. Leave unset to refuse them in `enforce` mode
   */
  opaqueClients?: "any";
  /**
   * `enforce` (default) refuses every token the checks above refuse. `log`
   * is the rollout step: a token refused only by this API's policy (audience,
   * token type, `scope`, subject or client) is still accepted the old way
   * (signature and issuer, then userinfo) and a warning is logged once per
   * reason, audience and client. Expired, forged or malformed tokens and
   * userinfo refusals are refused in both modes. See `resolveAccessTokenMode`
   */
  mode?: AccessTokenMode;
  /**
   * Logger for the creation line and policy warnings (defaults to `console`).
   * `error`, when given, carries the creation error for an `enforce` verifier
   * that names no client; `warn` does otherwise
   */
  logger?: Pick<Console, "info" | "warn"> & Partial<Pick<Console, "error">>;
};

/** Whether the API refuses or only logs tokens its policy would refuse */
type AccessTokenMode = "log" | "enforce";

type VerifiedAccessToken = {
  /** Userinfo claims for the token, the authoritative identity */
  claims: UserInfoClaims;
  /**
   * The JWT payload, or null for an opaque token. Signature-verified, except
   * in `log` mode when the signing key was unavailable or unknown: then it is
   * decoded only (algorithm, issuer and validity period checked) and the
   * token was accepted by userinfo
   */
  jwt: JWTPayload | null;
};

type AccessTokenVerifier = {
  /**
   * Verify a bearer access token and resolve its userinfo claims. A JWT must
   * carry a valid signature, the expected issuer, an accepted audience and a
   * `scope` claim (access tokens only, never an ID token); every token, JWT or
   * opaque, must then be accepted by userinfo, so a revoked token (sign-out)
   * stops resolving within the cache window
   * @throws {AuthenticationError} When the token is refused or cannot be checked
   */
  verify: (token: string) => Promise<VerifiedAccessToken>;
  /** Userinfo claims already cached for a token by `verify`, if any */
  getCachedClaims: (token: string) => UserInfoClaims | undefined;
  /** The query client holding the userinfo cache */
  queryClient: QueryClient;
};

/** Error codes thrown by the verifier */
const ACCESS_TOKEN_ERROR = {
  invalidToken: "INVALID_TOKEN",
  invalidAudience: "INVALID_TOKEN_AUDIENCE",
  notAccessToken: "NOT_AN_ACCESS_TOKEN",
  userinfoRejected: "USERINFO_REJECTED",
  userinfoUnavailable: "USERINFO_UNAVAILABLE",
  subjectMismatch: "SUBJECT_MISMATCH",
  invalidClient: "INVALID_TOKEN_CLIENT",
} as const;

/**
 * A refusal that comes from this API's policy rather than from the token
 * being bad, which `log` mode waives. Still an `AuthenticationError`
 */
class PolicyRefusal extends AuthenticationError {
  /**
   * The token's payload, once its signature, issuer and expiry are established:
   * verified against the key set, or during a signing key outage decoded from a
   * token this cache already verified
   */
  readonly payload?: JWTPayload;

  constructor(message: string, code: string, payload?: JWTPayload) {
    super(message, code);
    this.payload = payload;
  }
}

/**
 * Most distinct mismatch warnings kept per refusal reason before that reason
 * stops logging, so self-registered clients flooding one reason cannot hide
 * the others
 */
const MAX_WARNED_MISMATCHES_PER_REASON = 200;

/** The key set could not be read (an outage), so the signature is unchecked */
class SigningKeysUnavailable extends AuthenticationError {
  constructor() {
    super(
      "Identity provider signing keys are unavailable",
      ACCESS_TOKEN_ERROR.userinfoUnavailable,
    );
  }
}

/** No key in the set matches the token's (an unknown key, or a fresh rotation) */
class UnknownSigningKey extends AuthenticationError {
  constructor() {
    super(
      "No identity provider signing key matches the token",
      ACCESS_TOKEN_ERROR.invalidToken,
    );
  }
}

/**
 * Read an access token mode from config (e.g. `AUTH_AUDIENCE_MODE`). Unset
 * means `log`, with a warning (the rollout default); an unrecognized value also
 * means `log` with a warning naming it, so a typo never silently picks a mode
 * @param value - Raw config value
 * @param name - Config name for the warnings
 */
const resolveAccessTokenMode = (
  value: string | undefined,
  name = "AUTH_AUDIENCE_MODE",
): AccessTokenMode => {
  const normalized = value?.trim().toLowerCase();

  if (!normalized) {
    console.warn(
      `${name} not set, access tokens for other APIs or clients are logged, not refused`,
    );
    return "log";
  }

  if (normalized === "log" || normalized === "enforce") return normalized;

  console.warn(
    `${name} is "${value}", expected "log" or "enforce"; using "log", so access tokens for other APIs or clients are logged, not refused`,
  );
  return "log";
};

/**
 * How long after a token was last verified its claims may be served while
 * userinfo cannot answer. The query client must keep entries at least this
 * long: `createAuthQueryClient` sets its `gcTime` to match
 */
const OUTAGE_GRACE_MS = 5 * 60_000;

/** How often each kind of outage grace warning may repeat */
const OUTAGE_WARNING_INTERVAL_MS = 60_000;

/** Whether a bearer token is a JWT (three dot-separated parts) */
const isJwtFormat = (token: string): boolean => token.split(".").length === 3;

/**
 * Create a verifier for bearer access tokens issued by Gatekeeper, the shared
 * resource-server check every Omni API should use: JWKS signature (EdDSA by
 * default), issuer and audience for a JWT, the API's own sign-in clients for an
 * opaque token, userinfo for every token (with a 30 second cache), and ID
 * tokens refused
 * @param config - Identity provider URLs and the API's accepted audiences
 */
const createAccessTokenVerifier = (
  config: AccessTokenVerifierConfig,
): AccessTokenVerifier => {
  const baseUrl = normalizeIdentifier(config.authBaseUrl);
  const issuer = config.issuer ?? baseUrl;
  const userinfoUrl = config.userinfoUrl ?? `${baseUrl}/oauth2/userinfo`;
  const audiences = toAudienceList(config.audience ?? []);
  const algorithms = toAlgorithmList(config.algorithms);
  const queryClient = config.queryClient ?? createAuthQueryClient();
  const doFetch = config.fetch ?? fetch;
  const mode: AccessTokenMode = config.mode ?? "enforce";
  const logger = config.logger ?? console;
  const clientIds = (
    typeof config.clientIds === "string"
      ? config.clientIds.split(",")
      : [...(config.clientIds ?? [])]
  )
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  const anyOpaqueClient =
    clientIds.length === 0 && config.opaqueClients === "any";
  // Refusing opaque tokens from unnamed clients needs an explicit `enforce`:
  // a caller that leaves `mode` unset keeps accepting them (loudly), so a
  // dependency bump alone never signs its users out
  const opaqueUnbound =
    anyOpaqueClient || (clientIds.length === 0 && config.mode === undefined);
  const opted =
    config.mode !== undefined ||
    config.clientIds !== undefined ||
    config.opaqueClients !== undefined;

  // Only a caller that opted into the token policy is told about it, except
  // that refusing every opaque token is always said out loud
  if (opted) {
    logger.info(
      `[auth] Access token check: mode=${mode} audiences=${audiences.join(",") || "(none, every JWT refused)"} clients=${clientIds.join(",") || (anyOpaqueClient ? "(any)" : "(none)")}`,
    );
  }
  if (clientIds.length === 0 && !anyOpaqueClient) {
    if (mode === "enforce") {
      const message =
        config.mode === "enforce"
          ? '[auth] AUTH_CLIENT_IDS is not set, so every opaque access token is refused (enforce mode). Set it to this API\'s sign-in client ids, or pass opaqueClients: "any" for an API with no client of its own'
          : '[auth] AUTH_CLIENT_IDS is not set, so opaque access tokens from any client are accepted. Set it to this API\'s sign-in client ids, or pass opaqueClients: "any" for an API with no client of its own; with mode "enforce" they are refused';
      // Called on the logger, so a logger that relies on `this` keeps it
      if (logger.error) logger.error(message);
      else logger.warn(message);
    } else {
      logger.warn(
        "[auth] AUTH_CLIENT_IDS is not set: opaque access tokens are logged now and refused once this API enforces",
      );
    }
  }

  const warned = new Map<string, Set<string>>();
  /** Log a waived refusal once per reason, audience and client */
  const warnOnce = (code: string, aud: unknown, azp: unknown): void => {
    const audience = Array.isArray(aud) ? aud.join(",") : String(aud ?? "-");
    const client = String(azp ?? "-");
    const key = `${audience}|${client}`;
    let seen = warned.get(code);
    if (!seen) {
      seen = new Set();
      warned.set(code, seen);
    }
    if (seen.has(key)) return;
    if (seen.size >= MAX_WARNED_MISMATCHES_PER_REASON) {
      // Logged once, when the cap is first passed
      if (seen.size === MAX_WARNED_MISMATCHES_PER_REASON) {
        seen.add("\u0000capped");
        logger.warn(
          `[auth] ${MAX_WARNED_MISMATCHES_PER_REASON} distinct ${code} mismatches logged, further ones suppressed`,
        );
      }
      return;
    }
    seen.add(key);
    logger.warn(
      `[auth] ${code} (log mode, accepted): aud=${audience} azp=${client}`,
    );
  };

  const outageWarnedAt = new Map<string, number>();
  /** Log an outage grace warning at most once a minute per kind of outage */
  const warnOutage = (message: string): void => {
    const now = Date.now();
    const last = outageWarnedAt.get(message);
    if (last !== undefined && now - last < OUTAGE_WARNING_INTERVAL_MS) return;
    outageWarnedAt.set(message, now);
    logger.warn(message);
  };

  let jwks: JWTVerifyGetKey | undefined = config.jwks;
  const getJwks = (): JWTVerifyGetKey => {
    jwks ??= createRemoteJWKSet(new URL(config.jwksUrl ?? `${baseUrl}/jwks`));
    return jwks;
  };

  /** Verify a JWT access token locally, refusing ID tokens and other APIs' tokens */
  const verifyJwt = async (token: string): Promise<JWTPayload> => {
    // An API that names no audience refuses every JWT before touching the key
    // set, so a key outage or a forged token never changes the answer. `log`
    // mode verifies first, so the waived refusal carries a checked payload
    if (mode === "enforce" && audiences.length === 0) {
      throw new AuthenticationError(
        "This API accepts no JWT access tokens",
        ACCESS_TOKEN_ERROR.invalidAudience,
      );
    }

    let typ: string | undefined;
    try {
      ({ typ } = decodeProtectedHeader(token));
    } catch {
      throw new AuthenticationError(
        "Access token is malformed",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, getJwks(), {
        issuer,
        algorithms,
        requiredClaims: ["exp"],
      }));
    } catch (err) {
      // A key set the identity provider cannot serve is an outage, not a bad
      // token, so it must not sign anyone out
      if (!isTokenFault(err)) throw new SigningKeysUnavailable();
      if (isUnknownSigningKey(err)) throw new UnknownSigningKey();

      throw new AuthenticationError(
        "Access token signature, issuer or expiry is invalid",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    // Policy checks run after the signature, so a waived refusal in `log`
    // mode always carries a payload whose signature was checked
    checkPolicy(payload, typ);
    return payload;
  };

  /**
   * This API's policy for a JWT whose signature, issuer and expiry are already
   * established: token type, subject, audience and `scope`
   * @throws {PolicyRefusal} When the policy refuses the token
   */
  const checkPolicy = (payload: JWTPayload, typ: string | undefined): void => {
    if (!isAccessTokenType(typ)) {
      throw new PolicyRefusal(
        `Unexpected token type ${typ}`,
        ACCESS_TOKEN_ERROR.invalidToken,
        payload,
      );
    }

    if (typeof payload.sub !== "string" || payload.sub.length === 0) {
      throw new PolicyRefusal(
        "Missing required 'sub' claim",
        ACCESS_TOKEN_ERROR.invalidToken,
        payload,
      );
    }

    if (audiences.length === 0) {
      throw new PolicyRefusal(
        "This API accepts no JWT access tokens",
        ACCESS_TOKEN_ERROR.invalidAudience,
        payload,
      );
    }

    if (!hasAcceptedAudience(payload, audiences)) {
      throw new PolicyRefusal(
        "Access token audience is not accepted by this API",
        ACCESS_TOKEN_ERROR.invalidAudience,
        payload,
      );
    }

    // An ID token never carries `scope`; an access token always does. This
    // holds even if an OAuth client id were ever equal to a resource URL
    if (!hasScopeClaim(payload)) {
      throw new PolicyRefusal(
        "Token is not an access token",
        ACCESS_TOKEN_ERROR.notAccessToken,
        payload,
      );
    }
  };

  const fetchClaims = async (token: string): Promise<UserInfoClaims> => {
    let response: Response;
    try {
      response = await doFetch(userinfoUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AuthenticationError(
        "Userinfo is unreachable",
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    }

    // Only a 5xx or a 429 means userinfo could not answer; any other failure
    // is a refusal, so the outage grace fails closed
    if (response.status >= 500 || response.status === 429) {
      throw new AuthenticationError(
        `Userinfo request failed (${response.status})`,
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    }

    if (!response.ok) {
      throw new AuthenticationError(
        `Userinfo refused the token (${response.status})`,
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );
    }

    const claims = (await response.json()) as UserInfoClaims;

    if (typeof claims?.sub !== "string" || claims.sub.length === 0) {
      throw new AuthenticationError(
        "Userinfo returned no subject",
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );
    }

    return claims;
  };

  const queryKey = (accessToken: string) =>
    ["UserInfo", { accessToken }] as const;

  const getCachedClaims = (token: string): UserInfoClaims | undefined =>
    queryClient.getQueryData<UserInfoClaims>(queryKey(token));

  /**
   * Read userinfo through the cache. `fetchQuery` refetches once the claims
   * are stale, so a revoked token stops resolving within 30 seconds. When
   * userinfo cannot answer (5xx, 429, network) the token's last verified
   * claims are reused for up to `OUTAGE_GRACE_MS` while the cache still holds
   * them, so an identity provider blip does not sign everyone out. A refusal
   * (401/403) is never papered over: the token's cached claims are dropped, so
   * a later outage cannot bring them back
   */
  const readClaims = async (token: string): Promise<UserInfoClaims> => {
    try {
      return await queryClient.fetchQuery({
        queryKey: queryKey(token),
        queryFn: () => fetchClaims(token),
      });
    } catch (err) {
      const unavailable =
        err instanceof AuthenticationError &&
        err.code === ACCESS_TOKEN_ERROR.userinfoUnavailable;

      if (!unavailable) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
        throw err;
      }

      const state = queryClient.getQueryState<UserInfoClaims>(queryKey(token));
      if (
        state?.data !== undefined &&
        Date.now() - state.dataUpdatedAt <= OUTAGE_GRACE_MS
      ) {
        warnOutage(
          "[auth] Identity provider unavailable, serving the token's last verified claims",
        );
        return state.data;
      }

      throw err;
    }
  };

  /**
   * Refuse a policy failure in `enforce` mode; in `log` mode warn once and let
   * the token through. Only a subject mismatch drops the token's cached claims,
   * since userinfo itself disowned them: every other refusal is this API's own
   * policy, which the outage grace checks again, and the cache may be shared
   * with a verifier whose policy accepts the token
   */
  const applyPolicy = (
    token: string,
    refusal: PolicyRefusal,
    aud: unknown,
    azp: unknown,
  ) => {
    if (mode === "enforce") {
      if (refusal.code === ACCESS_TOKEN_ERROR.subjectMismatch) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
      }
      throw refusal;
    }
    warnOnce(refusal.code, aud, azp);
  };

  /**
   * Read a JWT whose signature cannot be checked right now, checking what can
   * be: the header algorithm, issuer, expiry and not-before, as `jwtVerify`
   * would. Never trusted alone: the caller also needs cached claims a verifier
   * on this cache checked, or userinfo's answer
   * @throws {AuthenticationError} INVALID_TOKEN when any of those fail
   */
  const readUnverifiedJwt = (
    token: string,
  ): { payload: JWTPayload; typ: string | undefined } => {
    let payload: JWTPayload;
    let typ: string | undefined;
    let alg: string | undefined;
    try {
      payload = decodeJwt(token);
      ({ typ, alg } = decodeProtectedHeader(token));
    } catch {
      throw new AuthenticationError(
        "Access token is malformed",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    const now = Date.now();
    if (
      alg === undefined ||
      !algorithms.includes(alg) ||
      payload.iss !== issuer ||
      typeof payload.exp !== "number" ||
      payload.exp * 1000 <= now ||
      (payload.nbf !== undefined &&
        (typeof payload.nbf !== "number" || payload.nbf * 1000 > now))
    ) {
      throw new AuthenticationError(
        "Access token algorithm, issuer or validity period is invalid",
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    }

    return { payload, typ };
  };

  /**
   * Verify a JWT, riding out a signing key outage within the same grace as a
   * userinfo outage for a token this cache already verified. Userinfo is still
   * asked afterwards, so a signed-out token stays refused
   */
  const verifyJwtWithGrace = async (token: string): Promise<JWTPayload> => {
    try {
      return await verifyJwt(token);
    } catch (err) {
      if (!(err instanceof SigningKeysUnavailable)) throw err;

      const state = queryClient.getQueryState<UserInfoClaims>(queryKey(token));
      if (
        state?.data === undefined ||
        Date.now() - state.dataUpdatedAt > OUTAGE_GRACE_MS
      ) {
        throw err;
      }

      // The signature cannot be checked without the key set, but cached claims
      // mean a verifier on this cache did check it. Everything else is checked
      // again here, then this API's own policy, since the cache may be shared
      // with a verifier for another API
      let unverified: { payload: JWTPayload; typ: string | undefined };
      try {
        unverified = readUnverifiedJwt(token);
      } catch (invalid) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
        throw invalid;
      }
      const { payload, typ } = unverified;
      checkPolicy(payload, typ);

      warnOutage(
        "[auth] Identity provider signing keys unavailable, checking the token against its last verified claims",
      );
      return payload;
    }
  };

  const verify = async (token: string): Promise<VerifiedAccessToken> => {
    if (!isJwtFormat(token)) {
      // With no client of its own, an explicit `enforce` refuses before asking
      // userinfo
      if (clientIds.length === 0 && !opaqueUnbound && mode === "enforce") {
        throw new PolicyRefusal(
          "This API names no sign-in client, so it accepts no opaque access tokens",
          ACCESS_TOKEN_ERROR.invalidClient,
        );
      }

      const claims = await readClaims(token);
      const azp = (claims as { azp?: unknown }).azp;

      if (
        !opaqueUnbound &&
        (typeof azp !== "string" || !clientIds.includes(azp))
      ) {
        applyPolicy(
          token,
          new PolicyRefusal(
            "Access token was not issued to this API's client",
            ACCESS_TOKEN_ERROR.invalidClient,
          ),
          undefined,
          azp,
        );
      }

      return { claims, jwt: null };
    }

    let jwt: JWTPayload;
    try {
      jwt = await verifyJwtWithGrace(token);
    } catch (err) {
      // `log` mode: a signature that cannot be checked right now (the key set
      // is down, or the token's key is not in it yet after a rotation) is left
      // to userinfo, as before this check existed. Enforce mode refuses
      if (
        mode === "log" &&
        (err instanceof SigningKeysUnavailable ||
          err instanceof UnknownSigningKey)
      ) {
        const { payload, typ } = readUnverifiedJwt(token);
        const claims = await readClaims(token);
        warnOutage(
          "[auth] Signing key unavailable or unknown, the token was checked by userinfo alone (log mode)",
        );
        // The signature is unchecked, so the decoded payload is returned only
        // when userinfo describes the same subject: a mismatch is refused in
        // both modes (this whole path was refused before log mode existed)
        if (payload.sub !== claims.sub) {
          queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
          throw new AuthenticationError(
            "Userinfo subject does not match the token",
            ACCESS_TOKEN_ERROR.subjectMismatch,
          );
        }
        // Userinfo accepted it, so record what the policy would refuse, as
        // for a verified token; never refused here
        try {
          checkPolicy(payload, typ);
        } catch (policy) {
          if (!(policy instanceof PolicyRefusal)) throw policy;
          warnOnce(policy.code, payload.aud, payload.azp);
        }
        return { claims, jwt: payload };
      }

      if (!(err instanceof PolicyRefusal) || !err.payload) throw err;

      const { payload } = err;
      applyPolicy(token, err, payload.aud, payload.azp);

      // `log` mode: accepted the old way, by userinfo alone, noting a subject
      // mismatch enforce mode would also refuse
      const claims = await readClaims(token);
      if (typeof payload.sub === "string" && payload.sub !== claims.sub) {
        warnOnce(ACCESS_TOKEN_ERROR.subjectMismatch, payload.aud, payload.azp);
      }
      return { claims, jwt: payload };
    }

    // Always ask userinfo: it falls back to cached claims only when it cannot
    // answer, and a refusal (a signed-out token) drops them
    const claims = await readClaims(token);

    // OIDC Core 5.3.2: userinfo must describe the token's own subject
    if (jwt.sub !== claims.sub) {
      applyPolicy(
        token,
        new PolicyRefusal(
          "Userinfo subject does not match the token",
          ACCESS_TOKEN_ERROR.subjectMismatch,
        ),
        jwt.aud,
        jwt.azp,
      );
    }

    return { claims, jwt };
  };

  return { verify, getCachedClaims, queryClient };
};

export type {
  AccessTokenMode,
  AccessTokenVerifier,
  AccessTokenVerifierConfig,
  VerifiedAccessToken,
};
export {
  ACCESS_TOKEN_ERROR,
  createAccessTokenVerifier,
  isJwtFormat,
  resolveAccessTokenMode,
};
