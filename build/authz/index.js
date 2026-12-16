// src/authz/denyAll.ts
var NOT_CONFIGURED = "Authorization is not configured";

class DenyAllAuthzProvider {
  async checkPermission(_userId, _resourceType, _resourceId, _permission, _requestCache) {
    return false;
  }
  async checkPermissionsBatch(checks, _requestCache) {
    return checks.map((check) => ({ ...check, allowed: false }));
  }
  async listObjects(_userId, _resourceType, _permission, _accessToken) {
    throw new Error(NOT_CONFIGURED);
  }
  async grantShare(_input) {
    return { success: false, error: NOT_CONFIGURED };
  }
  async revokeShare(_input) {
    return { success: false, error: NOT_CONFIGURED };
  }
  async listShares(_input) {
    return { success: false, error: NOT_CONFIGURED };
  }
  async writeTuples(_tuples, _accessToken) {
    return { success: false, error: NOT_CONFIGURED };
  }
  async deleteTuples(_tuples, _accessToken) {
    return { success: false, error: NOT_CONFIGURED };
  }
  invalidateCache(_pattern) {}
  clearCache() {}
  async healthCheck() {
    return { healthy: false, message: NOT_CONFIGURED };
  }
  async close() {}
}

// src/util/cache.ts
var DEFAULT_TTL_MS = 300000;

class TtlCache {
  cache = new Map;
  defaultTtlMs;
  constructor(config) {
    this.defaultTtlMs = config?.defaultTtlMs ?? DEFAULT_TTL_MS;
  }
  get(key, version) {
    const entry = this.cache.get(key);
    if (!entry)
      return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    if (version !== undefined && entry.version !== version) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }
  set(key, value, ttlMs, version) {
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs),
      version
    });
  }
  has(key) {
    return this.get(key) !== null;
  }
  delete(key) {
    this.cache.delete(key);
  }
  invalidate(pattern) {
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        this.cache.delete(key);
      }
    }
  }
  invalidateByPrefix(prefix) {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of this.cache) {
      if (!key.startsWith(prefix))
        continue;
      if (now <= entry.expiresAt)
        removed++;
      this.cache.delete(key);
    }
    return removed;
  }
  clear() {
    this.cache.clear();
  }
  get size() {
    return this.cache.size;
  }
}

// src/util/log.ts
function log(level, module, message, data) {
  const entry = {
    ...data,
    level,
    module,
    message,
    timestamp: new Date().toISOString()
  };
  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else if (level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}

// src/util/circuitBreaker.ts
var DEFAULT_THRESHOLD = 5;
var DEFAULT_COOLDOWN_MS = 30000;

class CircuitBreaker {
  state = "closed";
  failures = 0;
  lastFailureTime = 0;
  threshold;
  cooldownMs;
  label;
  constructor(config) {
    this.threshold = config?.threshold ?? DEFAULT_THRESHOLD;
    this.cooldownMs = config?.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.label = config?.label ?? "circuit-breaker";
  }
  async execute(fn) {
    if (this.state === "open") {
      if (Date.now() - this.lastFailureTime > this.cooldownMs) {
        this.state = "half-open";
        log("info", this.label, "circuit half-open, attempting recovery");
      } else {
        throw new Error(`${this.label}: service unavailable (circuit open)`);
      }
    }
    try {
      const result = await fn();
      this.reset();
      return result;
    } catch (error) {
      this.recordFailure();
      throw error;
    }
  }
  isOpen() {
    if (this.state !== "open")
      return false;
    if (Date.now() - this.lastFailureTime > this.cooldownMs) {
      this.state = "half-open";
      return false;
    }
    return true;
  }
  reset() {
    if (this.failures > 0 || this.state !== "closed") {
      log("info", this.label, "circuit closed");
    }
    this.failures = 0;
    this.state = "closed";
  }
  recordFailure() {
    this.failures++;
    this.lastFailureTime = Date.now();
    if (this.failures >= this.threshold) {
      this.state = "open";
      log("error", this.label, `circuit opened after ${this.failures} consecutive failures`);
    }
  }
}

// src/authz/warden.ts
var REQUEST_TIMEOUT_MS = 5000;
var DEFAULT_CACHE_TTL_MS = 120000;
var checkContext = () => ({ current_time: new Date().toISOString() });
var toShareGrant = (grant) => ({
  userId: grant.user.replace(/^user:/, ""),
  relation: grant.relation,
  expiresAt: grant.expiresAt
});

class WardenAuthzProvider {
  config;
  circuitBreaker;
  permissionCache;
  constructor(config) {
    this.config = {
      ...config,
      cacheTtlMs: config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
    };
    this.circuitBreaker = new CircuitBreaker({
      threshold: config.circuitBreakerThreshold,
      cooldownMs: config.circuitBreakerCooldownMs,
      label: "warden-authz"
    });
    this.permissionCache = new TtlCache({
      defaultTtlMs: this.config.cacheTtlMs
    });
  }
  async checkPermission(userId, resourceType, resourceId, permission, requestCache) {
    const cacheKey = buildCacheKey(userId, resourceType, resourceId, permission);
    if (requestCache?.has(cacheKey)) {
      return requestCache.get(cacheKey);
    }
    const cached = this.permissionCache.get(cacheKey);
    if (cached !== null) {
      requestCache?.set(cacheKey, cached);
      return cached;
    }
    const startTime = Date.now();
    try {
      const allowed = await this.circuitBreaker.execute(async () => {
        const response = await fetch(`${this.config.apiUrl}/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.authHeaders()
          },
          body: JSON.stringify({
            user: `user:${userId}`,
            relation: permission,
            object: `${resourceType}:${resourceId}`,
            context: checkContext()
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
        if (!response.ok) {
          throw new Error(`AuthZ check failed: ${response.status}`);
        }
        const result = await response.json();
        return result.allowed;
      });
      requestCache?.set(cacheKey, allowed);
      this.permissionCache.set(cacheKey, allowed);
      log("info", "authz", "permission check", {
        userId,
        resourceType,
        resourceId,
        permission,
        allowed,
        durationMs: Date.now() - startTime
      });
      return allowed;
    } catch (err) {
      log("error", "authz", "permission check failed", {
        userId,
        resourceType,
        resourceId,
        permission,
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err)
      });
      throw err;
    }
  }
  async checkPermissionsBatch(checks, requestCache) {
    const results = [];
    const uncachedChecks = [];
    for (let i = 0;i < checks.length; i++) {
      const check = checks[i];
      const cacheKey = buildCacheKey(check.userId, check.resourceType, check.resourceId, check.permission);
      if (requestCache?.has(cacheKey)) {
        results[i] = { ...check, allowed: requestCache.get(cacheKey) };
        continue;
      }
      const cached = this.permissionCache.get(cacheKey);
      if (cached !== null) {
        requestCache?.set(cacheKey, cached);
        results[i] = { ...check, allowed: cached };
        continue;
      }
      uncachedChecks.push({ index: i, check });
    }
    if (uncachedChecks.length === 0)
      return results;
    const startTime = Date.now();
    try {
      const batchResults = await this.circuitBreaker.execute(async () => {
        const response = await fetch(`${this.config.apiUrl}/check/batch`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.authHeaders()
          },
          body: JSON.stringify({
            checks: uncachedChecks.map(({ check }) => ({
              user: `user:${check.userId}`,
              relation: check.permission,
              object: `${check.resourceType}:${check.resourceId}`,
              context: checkContext()
            }))
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
        if (!response.ok) {
          throw new Error(`AuthZ batch check failed: ${response.status}`);
        }
        const result = await response.json();
        return result.results;
      });
      for (let i = 0;i < uncachedChecks.length; i++) {
        const { index, check } = uncachedChecks[i];
        const allowed = batchResults[i].allowed;
        const cacheKey = buildCacheKey(check.userId, check.resourceType, check.resourceId, check.permission);
        requestCache?.set(cacheKey, allowed);
        this.permissionCache.set(cacheKey, allowed);
        results[index] = { ...check, allowed };
      }
      log("info", "authz", "batch permission check", {
        total: checks.length,
        fetched: uncachedChecks.length,
        durationMs: Date.now() - startTime
      });
      return results;
    } catch (err) {
      log("error", "authz", "batch permission check failed", {
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err)
      });
      throw err;
    }
  }
  async listObjects(userId, resourceType, permission, accessToken) {
    const startTime = Date.now();
    try {
      const ids = await this.circuitBreaker.execute(async () => {
        const response = await fetch(`${this.config.apiUrl}/list-objects`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.authHeaders(),
            ...!this.config.serviceKey && accessToken && { Authorization: `Bearer ${accessToken}` }
          },
          body: JSON.stringify({
            user: `user:${userId}`,
            relation: permission,
            type: resourceType,
            context: checkContext()
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
        if (!response.ok) {
          throw new Error(`AuthZ list objects failed: ${response.status}`);
        }
        const result = await response.json();
        return result.ids;
      });
      log("info", "authz", "list objects", {
        userId,
        resourceType,
        permission,
        count: ids.length,
        durationMs: Date.now() - startTime
      });
      return ids;
    } catch (err) {
      log("error", "authz", "list objects failed", {
        userId,
        resourceType,
        permission,
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err)
      });
      throw err;
    }
  }
  async grantShare(input) {
    const expiresAt = input.expiresAt instanceof Date ? input.expiresAt.toISOString() : input.expiresAt ?? undefined;
    const result = await this.shareRequest("POST", input, {
      user: `user:${input.userId}`,
      relation: input.relation,
      ...expiresAt && { expiresAt }
    });
    if (!result.success)
      return result;
    this.invalidateResourceFor(input);
    return { success: true, grant: toShareGrant(result.body.grant) };
  }
  async revokeShare(input) {
    const result = await this.shareRequest("DELETE", input, {
      user: `user:${input.userId}`,
      ...input.relation && { relation: input.relation }
    });
    if (!result.success)
      return result;
    this.invalidateResourceFor(input);
    return { success: true, revoked: result.body.revoked };
  }
  async listShares(input) {
    const result = await this.shareRequest("GET", input);
    if (!result.success)
      return result;
    return { success: true, grants: result.body.grants.map(toShareGrant) };
  }
  async writeTuples(tuples, accessToken) {
    if (tuples.length === 0)
      return { success: true };
    return this.syncDirect("POST", tuples, accessToken);
  }
  async deleteTuples(tuples, accessToken) {
    if (tuples.length === 0)
      return { success: true };
    return this.syncDirect("DELETE", tuples, accessToken);
  }
  invalidateCache(pattern) {
    this.permissionCache.invalidate(pattern);
  }
  clearCache() {
    this.permissionCache.clear();
  }
  async healthCheck() {
    try {
      const response = await fetch(`${this.config.apiUrl}/health`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      return {
        healthy: response.ok,
        message: response.ok ? "OK" : `Status ${response.status}`
      };
    } catch (error) {
      return {
        healthy: false,
        message: error instanceof Error ? error.message : "Unknown error"
      };
    }
  }
  async close() {}
  authHeaders() {
    if (this.config.serviceKey) {
      return { "X-Service-Key": this.config.serviceKey };
    }
    return {};
  }
  invalidateResourceFor(input) {
    this.permissionCache.invalidate(`${input.userId}:${input.resourceType}:${input.resourceId}:`);
  }
  shareAuth(target) {
    if (target.actingUserId) {
      return this.config.serviceKey ? {
        "X-Service-Key": this.config.serviceKey,
        "X-Acting-User": target.actingUserId
      } : null;
    }
    return target.accessToken ? { Authorization: `Bearer ${target.accessToken}` } : null;
  }
  async shareRequest(method, target, fields) {
    const object = `${target.resourceType}:${target.resourceId}`;
    const operation = `share ${method.toLowerCase()}`;
    const url = method === "GET" ? `${this.config.apiUrl}/shares?${new URLSearchParams({ object })}` : `${this.config.apiUrl}/shares`;
    const auth = this.shareAuth(target);
    if (!auth) {
      const error = target.actingUserId ? "Acting for a user needs the provider's service key" : "A share call needs the user it acts for";
      log("error", "authz", `${operation} failed`, {
        resourceType: target.resourceType,
        resourceId: target.resourceId,
        error
      });
      return { success: false, error };
    }
    try {
      const response = await fetch(url, {
        method,
        headers: {
          ...auth,
          ...method !== "GET" && { "Content-Type": "application/json" }
        },
        ...method !== "GET" && {
          body: JSON.stringify({ object, ...fields })
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) {
        const error = body?.message ?? `Warden API returned ${response.status}`;
        log("error", "authz", `${operation} failed`, {
          resourceType: target.resourceType,
          resourceId: target.resourceId,
          status: response.status,
          error
        });
        return { success: false, status: response.status, error };
      }
      log("info", "authz", operation, {
        resourceType: target.resourceType,
        resourceId: target.resourceId
      });
      return { success: true, body };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      log("error", "authz", `${operation} failed`, {
        resourceType: target.resourceType,
        resourceId: target.resourceId,
        error
      });
      return { success: false, error };
    }
  }
  async syncDirect(method, tuples, accessToken) {
    const operation = method === "POST" ? "write" : "delete";
    if (!this.config.serviceKey && !accessToken) {
      const errorMsg = "No service key or access token for Warden API authentication";
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length
      });
      return { success: false, error: errorMsg };
    }
    try {
      const headers = {
        "Content-Type": "application/json"
      };
      if (this.config.serviceKey) {
        headers["X-Service-Key"] = this.config.serviceKey;
      } else if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const response = await fetch(`${this.config.apiUrl}/tuples`, {
        method,
        headers,
        body: JSON.stringify({ tuples }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (response.ok) {
        log("info", "authz", `tuple ${operation}`, {
          tupleCount: tuples.length
        });
        return { success: true };
      }
      const errorMsg = `Warden API returned ${response.status}`;
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length
      });
      return { success: false, error: errorMsg };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length
      });
      return { success: false, error: errorMsg };
    }
  }
}
function buildCacheKey(userId, resourceType, resourceId, permission) {
  return `${userId}:${resourceType}:${resourceId}:${permission}`;
}
// src/authz/relations.ts
var WARDEN_RELATIONS = {
  organization: ["owner", "admin", "member"],
  workspace: ["owner", "admin", "member"],
  project: ["owner", "admin", "editor", "member", "viewer"],
  resource: ["owner", "editor", "viewer"],
  vortex_workflow: ["owner", "editor", "viewer"],
  vortex_integration: ["owner", "editor", "viewer"],
  vortex_plugin: ["owner", "editor", "viewer"],
  vortex_mcp_server: ["owner", "editor", "viewer"],
  profile: ["creator"],
  store: ["owner", "admin", "editor", "member"],
  keystone_site: ["admin", "editor", "viewer"],
  platform: ["admin", "staff"]
};
var WARDEN_SHAREABLE_TYPES = ["keystone_site"];
var WARDEN_SHARE_RELATIONS = ["admin", "editor", "viewer"];
// src/authz/staff.ts
var OMNI_PLATFORM_ID = "omni";
var SHADOW_LOG_DEDUPE_MS = 10 * 60000;
var staffGateModeFromEnv = (value) => value?.trim().toLowerCase() === "enforce" ? "enforce" : "shadow";
var missingStaffListSettings = ({
  apiUrl,
  serviceKey,
  authz
}) => {
  if (authz !== undefined)
    return authz ? [] : ["authz"];
  const missing = [];
  if (!apiUrl?.trim())
    missing.push("apiUrl");
  if (!serviceKey?.trim())
    missing.push("serviceKey");
  return missing;
};
var createStaffGate = ({
  gate,
  mode,
  apiUrl,
  serviceKey,
  authz: authzOverride
}) => {
  const enforce = mode === "enforce";
  const missing = missingStaffListSettings({
    apiUrl,
    serviceKey,
    authz: authzOverride
  });
  const configured = missing.length === 0;
  if (!configured) {
    log("error", "staff", "staff list not configured", { gate, missing });
    if (enforce) {
      throw new Error(`staff gate "${gate}" is in enforce mode but the staff list is not configured (missing: ${missing.join(", ")})`);
    }
  }
  const authz = authzOverride !== undefined ? authzOverride : configured && apiUrl && serviceKey ? new WardenAuthzProvider({
    apiUrl: apiUrl.trim(),
    serviceKey: serviceKey.trim()
  }) : null;
  const shadowLogged = new TtlCache({
    defaultTtlMs: SHADOW_LOG_DEDUPE_MS
  });
  const shadowLog = (key, message, data) => {
    if (shadowLogged.get(key) !== null)
      return;
    shadowLogged.set(key, true);
    log("warn", "staff", message, { gate, ...data });
  };
  const checkList = async (userId, level) => {
    if (!authz)
      throw new Error("staff list unavailable: authz not configured");
    const allowed = await authz.checkPermission(userId, "platform", OMNI_PLATFORM_ID, level);
    return allowed === true;
  };
  const compare = async (userId, legacyAllowed, level) => {
    if (!authz) {
      shadowLog("unconfigured", "staff list shadow check skipped", {
        reason: "authz not configured"
      });
      return;
    }
    if (!userId) {
      if (legacyAllowed) {
        shadowLog(`mismatch:none:${level}`, "staff list mismatch", {
          staffLevel: level,
          userId: null,
          legacy: true,
          staff: false
        });
      }
      return;
    }
    let staff;
    try {
      staff = await checkList(userId, level);
    } catch (err) {
      shadowLog(`failed:${userId}:${level}`, "staff list shadow check failed", {
        staffLevel: level,
        userId,
        legacy: legacyAllowed,
        error: err instanceof Error ? err.message : String(err)
      });
      return;
    }
    if (staff !== legacyAllowed) {
      shadowLog(`mismatch:${userId}:${level}:${legacyAllowed}`, "staff list mismatch", { staffLevel: level, userId, legacy: legacyAllowed, staff });
    }
  };
  const isStaff = async ({
    userId,
    legacyAllowed = false,
    level = "staff"
  }) => {
    if (!enforce) {
      compare(userId, legacyAllowed, level).catch(() => {});
      return legacyAllowed;
    }
    if (!userId)
      return false;
    try {
      return await checkList(userId, level);
    } catch (err) {
      log("error", "staff", "staff list check failed", {
        gate,
        staffLevel: level,
        userId,
        error: err instanceof Error ? err.message : String(err)
      });
      return false;
    }
  };
  return { mode: enforce ? "enforce" : "shadow", configured, isStaff };
};

// src/authz/index.ts
var createAuthzProvider = (config) => {
  if (!config?.apiUrl) {
    console.warn("Warden apiUrl not set, authorization disabled (all permission checks denied)");
    return new DenyAllAuthzProvider;
  }
  return new WardenAuthzProvider({ ...config, apiUrl: config.apiUrl });
};
export {
  DenyAllAuthzProvider,
  OMNI_PLATFORM_ID,
  WARDEN_RELATIONS,
  WARDEN_SHAREABLE_TYPES,
  WARDEN_SHARE_RELATIONS,
  WardenAuthzProvider,
  createAuthzProvider,
  createStaffGate,
  staffGateModeFromEnv
};
