import { TtlCache } from "../util/cache";
import { CircuitBreaker } from "../util/circuitBreaker";
import { log } from "../util/log";

import type {
  AuthzProvider,
  AuthzTuple,
  GrantShareInput,
  GrantShareResult,
  ListSharesResult,
  PermissionCheck,
  PermissionCheckResult,
  RevokeShareInput,
  RevokeShareResult,
  ShareFailure,
  ShareGrant,
  ShareTarget,
  TupleSyncResult,
} from "./interface";
import type {
  WardenRelation,
  WardenResourceType,
  WardenShareRelation,
} from "./relations";

/** Request timeout in milliseconds */
const REQUEST_TIMEOUT_MS = 5000;

/** Default permission cache TTL: 2 minutes */
const DEFAULT_CACHE_TTL_MS = 120_000;

/**
 * Check context carrying the current time, which the `time_based_access`
 * condition needs: without it an expiring grant never matches
 */
const checkContext = () => ({ current_time: new Date().toISOString() });

/** A grant as Warden's share routes return it */
type WardenShareGrant = {
  user: string;
  relation: WardenShareRelation;
  expiresAt: string | null;
};

const toShareGrant = (grant: WardenShareGrant): ShareGrant => ({
  userId: grant.user.replace(/^user:/, ""),
  relation: grant.relation,
  expiresAt: grant.expiresAt,
});

type WardenAuthzProviderConfig = {
  /** Warden PDP API URL */
  apiUrl?: string;
  /** Service key for service-to-service auth */
  serviceKey?: string;
  /**
   * @deprecated No longer used. Tuple writes go directly to the Warden PDP,
   * which confirms application; a Vortex webhook 200 did not, so it could
   * silently drop tuples. Accepted for backwards compatibility and ignored.
   */
  vortexUrl?: string;
  /** @deprecated No longer used. See {@link vortexUrl}. */
  vortexWebhookSecret?: string;
  /** @deprecated No longer used. See {@link vortexUrl}. */
  source?: string;
  /** Permission cache TTL in milliseconds */
  cacheTtlMs?: number;
  /** Circuit breaker failure threshold */
  circuitBreakerThreshold?: number;
  /** Circuit breaker cooldown in milliseconds */
  circuitBreakerCooldownMs?: number;
};

/**
 * Warden authorization provider.
 * Uses OpenFGA-compatible API for permission checks.
 *
 * Features:
 * - Two-layer caching (request-scoped + TTL cache)
 * - Circuit breaker (fail-closed for security)
 * - Direct, confirmed tuple writes/deletes to the PDP
 * - Batch permission checks
 * - List objects ("Shared with you") and per-resource share helpers
 * - Current time sent with every check, so expiring grants evaluate
 * - Structured JSON logging
 */
class WardenAuthzProvider implements AuthzProvider {
  private readonly config: Required<
    Pick<WardenAuthzProviderConfig, "cacheTtlMs">
  > &
    WardenAuthzProviderConfig & { apiUrl: string };
  private readonly circuitBreaker: CircuitBreaker;
  private readonly permissionCache: TtlCache<boolean>;

  constructor(config: WardenAuthzProviderConfig & { apiUrl: string }) {
    this.config = {
      ...config,
      cacheTtlMs: config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS,
    };
    this.circuitBreaker = new CircuitBreaker({
      threshold: config.circuitBreakerThreshold,
      cooldownMs: config.circuitBreakerCooldownMs,
      label: "warden-authz",
    });
    this.permissionCache = new TtlCache({
      defaultTtlMs: this.config.cacheTtlMs,
    });
  }

  async checkPermission<T extends WardenResourceType>(
    userId: string,
    resourceType: T,
    resourceId: string,
    permission: WardenRelation<T>,
    requestCache?: Map<string, boolean>,
  ): Promise<boolean> {
    const cacheKey = buildCacheKey(
      userId,
      resourceType,
      resourceId,
      permission,
    );

    // Layer 1: Request-scoped cache
    if (requestCache?.has(cacheKey)) {
      return requestCache.get(cacheKey)!;
    }

    // Layer 2: TTL cache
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
            ...this.authHeaders(),
          },
          body: JSON.stringify({
            user: `user:${userId}`,
            relation: permission,
            object: `${resourceType}:${resourceId}`,
            context: checkContext(),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          throw new Error(`AuthZ check failed: ${response.status}`);
        }

        const result = (await response.json()) as { allowed: boolean };
        return result.allowed;
      });

      // Store in both caches
      requestCache?.set(cacheKey, allowed);
      this.permissionCache.set(cacheKey, allowed);

      log("info", "authz", "permission check", {
        userId,
        resourceType,
        resourceId,
        permission,
        allowed,
        durationMs: Date.now() - startTime,
      });

      return allowed;
    } catch (err) {
      log("error", "authz", "permission check failed", {
        userId,
        resourceType,
        resourceId,
        permission,
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err),
      });
      // Fail-closed: deny access when PDP is unavailable
      throw err;
    }
  }

  async checkPermissionsBatch(
    checks: PermissionCheck[],
    requestCache?: Map<string, boolean>,
  ): Promise<PermissionCheckResult[]> {
    const results: PermissionCheckResult[] = [];
    const uncachedChecks: Array<{
      index: number;
      check: PermissionCheck;
    }> = [];

    // Check caches first
    for (let i = 0; i < checks.length; i++) {
      const check = checks[i];
      const cacheKey = buildCacheKey(
        check.userId,
        check.resourceType,
        check.resourceId,
        check.permission,
      );

      // Layer 1: Request-scoped cache
      if (requestCache?.has(cacheKey)) {
        results[i] = { ...check, allowed: requestCache.get(cacheKey)! };
        continue;
      }

      // Layer 2: TTL cache
      const cached = this.permissionCache.get(cacheKey);
      if (cached !== null) {
        requestCache?.set(cacheKey, cached);
        results[i] = { ...check, allowed: cached };
        continue;
      }

      uncachedChecks.push({ index: i, check });
    }

    if (uncachedChecks.length === 0) return results;

    const startTime = Date.now();

    try {
      const batchResults = await this.circuitBreaker.execute(async () => {
        const response = await fetch(`${this.config.apiUrl}/check/batch`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.authHeaders(),
          },
          body: JSON.stringify({
            checks: uncachedChecks.map(({ check }) => ({
              user: `user:${check.userId}`,
              relation: check.permission,
              object: `${check.resourceType}:${check.resourceId}`,
              context: checkContext(),
            })),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          throw new Error(`AuthZ batch check failed: ${response.status}`);
        }

        const result = (await response.json()) as {
          results: Array<{ allowed: boolean }>;
        };
        return result.results;
      });

      for (let i = 0; i < uncachedChecks.length; i++) {
        const { index, check } = uncachedChecks[i];
        const allowed = batchResults[i].allowed;
        const cacheKey = buildCacheKey(
          check.userId,
          check.resourceType,
          check.resourceId,
          check.permission,
        );

        requestCache?.set(cacheKey, allowed);
        this.permissionCache.set(cacheKey, allowed);
        results[index] = { ...check, allowed };
      }

      log("info", "authz", "batch permission check", {
        total: checks.length,
        fetched: uncachedChecks.length,
        durationMs: Date.now() - startTime,
      });

      return results;
    } catch (err) {
      log("error", "authz", "batch permission check failed", {
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  async listObjects<T extends WardenResourceType>(
    userId: string,
    resourceType: T,
    permission: WardenRelation<T>,
    accessToken?: string,
  ): Promise<string[]> {
    const startTime = Date.now();

    try {
      const ids = await this.circuitBreaker.execute(async () => {
        const response = await fetch(`${this.config.apiUrl}/list-objects`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.authHeaders(),
            ...(!this.config.serviceKey &&
              accessToken && { Authorization: `Bearer ${accessToken}` }),
          },
          body: JSON.stringify({
            user: `user:${userId}`,
            relation: permission,
            type: resourceType,
            context: checkContext(),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          throw new Error(`AuthZ list objects failed: ${response.status}`);
        }

        const result = (await response.json()) as { ids: string[] };
        return result.ids;
      });

      log("info", "authz", "list objects", {
        userId,
        resourceType,
        permission,
        count: ids.length,
        durationMs: Date.now() - startTime,
      });

      return ids;
    } catch (err) {
      log("error", "authz", "list objects failed", {
        userId,
        resourceType,
        permission,
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  async grantShare(input: GrantShareInput): Promise<GrantShareResult> {
    const expiresAt =
      input.expiresAt instanceof Date
        ? input.expiresAt.toISOString()
        : (input.expiresAt ?? undefined);

    const result = await this.shareRequest<{ grant: WardenShareGrant }>(
      "POST",
      input,
      {
        user: `user:${input.userId}`,
        relation: input.relation,
        ...(expiresAt && { expiresAt }),
      },
    );
    if (!result.success) return result;

    this.invalidateResourceFor(input);
    return { success: true, grant: toShareGrant(result.body.grant) };
  }

  async revokeShare(input: RevokeShareInput): Promise<RevokeShareResult> {
    const result = await this.shareRequest<{ revoked: number }>(
      "DELETE",
      input,
      {
        user: `user:${input.userId}`,
        ...(input.relation && { relation: input.relation }),
      },
    );
    if (!result.success) return result;

    this.invalidateResourceFor(input);
    return { success: true, revoked: result.body.revoked };
  }

  async listShares(input: ShareTarget): Promise<ListSharesResult> {
    const result = await this.shareRequest<{ grants: WardenShareGrant[] }>(
      "GET",
      input,
    );
    if (!result.success) return result;

    return { success: true, grants: result.body.grants.map(toShareGrant) };
  }

  async writeTuples(
    tuples: AuthzTuple[],
    accessToken?: string,
  ): Promise<TupleSyncResult> {
    if (tuples.length === 0) return { success: true };

    return this.syncDirect("POST", tuples, accessToken);
  }

  async deleteTuples(
    tuples: AuthzTuple[],
    accessToken?: string,
  ): Promise<TupleSyncResult> {
    if (tuples.length === 0) return { success: true };

    return this.syncDirect("DELETE", tuples, accessToken);
  }

  invalidateCache(pattern: string): void {
    this.permissionCache.invalidate(pattern);
  }

  clearCache(): void {
    this.permissionCache.clear();
  }

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    try {
      const response = await fetch(`${this.config.apiUrl}/health`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return {
        healthy: response.ok,
        message: response.ok ? "OK" : `Status ${response.status}`,
      };
    } catch (error) {
      return {
        healthy: false,
        message: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  async close(): Promise<void> {}

  private authHeaders(): Record<string, string> {
    if (this.config.serviceKey) {
      return { "X-Service-Key": this.config.serviceKey };
    }
    return {};
  }

  /**
   * Drop the cached answers for one person on one resource after their grant
   * changed. Other instances keep theirs until the cache TTL ends
   */
  private invalidateResourceFor(input: ShareTarget & { userId: string }) {
    this.permissionCache.invalidate(
      `${input.userId}:${input.resourceType}:${input.resourceId}:`,
    );
  }

  /**
   * How a share call names the signed-in user, so Warden checks their admin
   * role: the service key plus the user the product verified, or the user's
   * own token. Never the service key alone, which would skip that check
   */
  private shareAuth(target: ShareTarget): Record<string, string> | null {
    if (target.actingUserId) {
      return this.config.serviceKey
        ? {
            "X-Service-Key": this.config.serviceKey,
            "X-Acting-User": target.actingUserId,
          }
        : null;
    }

    return target.accessToken
      ? { Authorization: `Bearer ${target.accessToken}` }
      : null;
  }

  /**
   * Call a share route as the signed-in user (see `shareAuth`). A GET sends
   * the object as a query parameter, the others send it in the body with
   * `fields`
   */
  private async shareRequest<T>(
    method: "GET" | "POST" | "DELETE",
    target: ShareTarget,
    fields?: Record<string, unknown>,
  ): Promise<{ success: true; body: T } | ShareFailure> {
    const object = `${target.resourceType}:${target.resourceId}`;
    const operation = `share ${method.toLowerCase()}`;
    const url =
      method === "GET"
        ? `${this.config.apiUrl}/shares?${new URLSearchParams({ object })}`
        : `${this.config.apiUrl}/shares`;

    const auth = this.shareAuth(target);

    if (!auth) {
      const error = target.actingUserId
        ? "Acting for a user needs the provider's service key"
        : "A share call needs the user it acts for";
      log("error", "authz", `${operation} failed`, {
        resourceType: target.resourceType,
        resourceId: target.resourceId,
        error,
      });
      return { success: false, error };
    }

    try {
      const response = await fetch(url, {
        method,
        headers: {
          ...auth,
          ...(method !== "GET" && { "Content-Type": "application/json" }),
        },
        ...(method !== "GET" && {
          body: JSON.stringify({ object, ...fields }),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const body = (await response.json().catch(() => null)) as
        | (T & { message?: string })
        | null;

      if (!response.ok || !body) {
        const error = body?.message ?? `Warden API returned ${response.status}`;
        log("error", "authz", `${operation} failed`, {
          resourceType: target.resourceType,
          resourceId: target.resourceId,
          status: response.status,
          error,
        });
        return { success: false, status: response.status, error };
      }

      log("info", "authz", operation, {
        resourceType: target.resourceType,
        resourceId: target.resourceId,
      });
      return { success: true, body };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      log("error", "authz", `${operation} failed`, {
        resourceType: target.resourceType,
        resourceId: target.resourceId,
        error,
      });
      return { success: false, error };
    }
  }

  private async syncDirect(
    method: "POST" | "DELETE",
    tuples: AuthzTuple[],
    accessToken?: string,
  ): Promise<TupleSyncResult> {
    const operation = method === "POST" ? "write" : "delete";

    if (!this.config.serviceKey && !accessToken) {
      const errorMsg =
        "No service key or access token for Warden API authentication";
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length,
      });
      return { success: false, error: errorMsg };
    }

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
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
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.ok) {
        log("info", "authz", `tuple ${operation}`, {
          tupleCount: tuples.length,
        });
        return { success: true };
      }

      const errorMsg = `Warden API returned ${response.status}`;
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length,
      });
      return { success: false, error: errorMsg };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      log("error", "authz", `tuple ${operation} failed`, {
        error: errorMsg,
        tupleCount: tuples.length,
      });
      return { success: false, error: errorMsg };
    }
  }
}

function buildCacheKey(
  userId: string,
  resourceType: string,
  resourceId: string,
  permission: string,
): string {
  return `${userId}:${resourceType}:${resourceId}:${permission}`;
}

export type { WardenAuthzProviderConfig };
export { WardenAuthzProvider };
