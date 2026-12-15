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

// src/billing/aether.ts
var REQUEST_TIMEOUT_MS = 1e4;
var REQUEST_RETRIES = 2;
var RETRY_BACKOFF_MS = 200;
var DEFAULT_CACHE_TTL_MS = 300000;

class AetherBillingProvider {
  config;
  circuitBreaker;
  cache;
  constructor(config) {
    this.config = {
      ...config,
      cacheTtlMs: config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
    };
    this.circuitBreaker = new CircuitBreaker({
      threshold: config.circuitBreakerThreshold,
      cooldownMs: config.circuitBreakerCooldownMs,
      label: "aether-billing"
    });
    this.cache = new TtlCache({
      defaultTtlMs: this.config.cacheTtlMs
    });
  }
  async getEntitlements(entityType, entityId, productId, accessToken) {
    const result = await this.getEntitlementsResult(entityType, entityId, productId, accessToken);
    return result.status === "success" ? result.data : null;
  }
  async getEntitlementsResult(entityType, entityId, productId, _accessToken) {
    const cacheKey = `${entityType}:${entityId}:${productId ?? "all"}`;
    const cached = this.cache.get(cacheKey);
    if (cached)
      return { status: "success", data: cached };
    if (this.circuitBreaker.isOpen()) {
      log("warn", "billing", "circuit breaker open, entitlements unavailable");
      return { status: "unavailable", error: "circuit breaker open" };
    }
    try {
      const appId = productId ?? this.config.appId;
      const url = new URL(`${this.config.baseUrl}/entitlements/${appId}/${entityType}/${entityId}`);
      const response = await this.resilientFetch(url.toString(), {
        headers: this.serviceHeaders()
      });
      if (response.status === 404) {
        return { status: "not_found" };
      }
      if (!response.ok) {
        log("error", "billing", "failed to fetch entitlements", {
          status: response.status
        });
        return { status: "unavailable", error: `status ${response.status}` };
      }
      const result = await response.json();
      this.cache.set(cacheKey, result);
      return { status: "success", data: result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log("error", "billing", "error fetching entitlements", {
        error: message
      });
      return { status: "unavailable", error: message };
    }
  }
  async checkEntitlement(entityType, entityId, productId, featureKey, accessToken) {
    const entitlements = await this.getEntitlements(entityType, entityId, productId, accessToken);
    if (!entitlements)
      return null;
    const entitlement = entitlements.entitlements.find((e) => e.featureKey === featureKey);
    return entitlement?.value ?? null;
  }
  async getPrices(appName) {
    const response = await this.resilientFetch(`${this.config.baseUrl}/prices/${appName}`, { headers: this.serviceHeaders() });
    if (!response.ok)
      return [];
    const { prices } = await response.json();
    return prices;
  }
  async createCheckoutSession(params) {
    const { accessToken, ...checkout } = params;
    const response = await fetch(`${this.config.baseUrl}/checkout/session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...this.userHeaders(accessToken)
      },
      body: JSON.stringify({ appId: this.config.appId, ...checkout })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Failed to create checkout session");
    }
    const { url } = await response.json();
    return url;
  }
  async createCheckoutWithWorkspace(params) {
    const response = await fetch(`${this.config.baseUrl}/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...this.userHeaders(params.accessToken)
      },
      body: JSON.stringify({
        appId: params.appId,
        priceId: params.priceId,
        successUrl: params.successUrl,
        cancelUrl: params.cancelUrl,
        ...params.workspaceId && { workspaceId: params.workspaceId },
        ...params.createWorkspace && {
          createWorkspace: params.createWorkspace
        },
        ...params.quantity && { quantity: params.quantity },
        ...params.bundleSlug && { bundleSlug: params.bundleSlug },
        ...params.trialPeriodDays !== undefined && {
          trialPeriodDays: params.trialPeriodDays
        }
      })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Failed to create checkout session");
    }
    return response.json();
  }
  async getSubscription(entityType, entityId, accessToken) {
    try {
      const response = await this.resilientFetch(`${this.config.baseUrl}/billing-portal/subscription/${this.config.appId}/${entityType}/${entityId}`, {
        headers: this.userHeaders(accessToken)
      });
      if (!response.ok)
        return null;
      const { subscription } = await response.json();
      return subscription;
    } catch {
      return null;
    }
  }
  async listSubscriptions(entityType, entityId, accessToken) {
    try {
      const response = await this.resilientFetch(`${this.config.baseUrl}/billing-portal/subscriptions/${this.config.appId}/${entityType}/${entityId}`, {
        headers: this.userHeaders(accessToken)
      });
      if (!response.ok)
        return [];
      const { subscriptions } = await response.json();
      return subscriptions;
    } catch {
      return [];
    }
  }
  async getBillingPortalUrl(entityType, entityId, productId, returnUrl, accessToken, flow) {
    const response = await fetch(`${this.config.baseUrl}/billing-portal/${productId}/${entityType}/${entityId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...this.userHeaders(accessToken)
      },
      body: JSON.stringify({ productId, returnUrl, ...flow && { flow } })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Failed to get billing portal URL");
    }
    const { url } = await response.json();
    return url;
  }
  async cancelSubscription(entityType, entityId, accessToken) {
    const response = await fetch(`${this.config.baseUrl}/billing-portal/subscription/${this.config.appId}/${entityType}/${entityId}/cancel`, {
      method: "POST",
      headers: this.userHeaders(accessToken)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Failed to cancel subscription");
    }
    const { id } = await response.json();
    return id;
  }
  async renewSubscription(entityType, entityId, accessToken) {
    const response = await fetch(`${this.config.baseUrl}/billing-portal/subscription/${this.config.appId}/${entityType}/${entityId}/renew`, {
      method: "POST",
      headers: this.userHeaders(accessToken)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Failed to renew subscription");
    }
  }
  invalidateCache(entityType, entityId) {
    return this.cache.invalidateByPrefix(`${entityType}:${entityId}:`);
  }
  clearCache() {
    this.cache.clear();
  }
  async healthCheck() {
    try {
      const response = await fetch(`${this.config.baseUrl}/health`, {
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
  async getCreditBalance(entityType, entityId) {
    const response = await this.resilientFetch(`${this.config.baseUrl}/credits/${this.config.appId}/${entityType}/${entityId}/balance`, { headers: this.serviceHeaders() });
    if (!response.ok)
      return null;
    return await response.json();
  }
  async getAccountCredit(entityType, entityId, accessToken) {
    try {
      const response = await this.resilientFetch(`${this.config.baseUrl}/billing-portal/account-credit/${this.config.appId}/${entityType}/${entityId}`, { headers: this.userHeaders(accessToken) });
      if (!response.ok)
        return null;
      const { accountCredit } = await response.json();
      return accountCredit ?? null;
    } catch {
      return null;
    }
  }
  async checkCredits(entityType, entityId, amount) {
    const url = new URL(`${this.config.baseUrl}/credits/${this.config.appId}/${entityType}/${entityId}/check`);
    url.searchParams.set("amount", String(amount));
    const response = await this.resilientFetch(url.toString(), {
      headers: this.serviceHeaders()
    });
    if (!response.ok)
      return { sufficient: false, balance: 0 };
    return await response.json();
  }
  async deductCredits(entityType, entityId, amount, options = {}) {
    try {
      const response = await fetch(`${this.config.baseUrl}/credits/${this.config.appId}/${entityType}/${entityId}/deduct`, {
        method: "POST",
        headers: {
          ...this.serviceHeaders(),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ amount, ...options }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (response.status === 402) {
        const data = await response.json();
        return { status: "insufficient", balance: data.balance ?? 0 };
      }
      if (!response.ok) {
        return { status: "unavailable", error: `HTTP ${response.status}` };
      }
      const data = await response.json();
      return {
        status: "success",
        balance: data.balance,
        transactionId: data.transactionId
      };
    } catch (error) {
      return {
        status: "unavailable",
        error: error instanceof Error ? error.message : "deduct failed"
      };
    }
  }
  async addCredits(entityType, entityId, amount, type, options = {}) {
    const response = await fetch(`${this.config.baseUrl}/credits/${this.config.appId}/${entityType}/${entityId}/add`, {
      method: "POST",
      headers: {
        ...this.serviceHeaders(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ amount, type, ...options }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok)
      return null;
    return await response.json();
  }
  async reverseCharge(entityType, entityId, chargeId, options = {}) {
    try {
      const response = await fetch(`${this.config.baseUrl}/credits/${this.config.appId}/${entityType}/${entityId}/reverse`, {
        method: "POST",
        headers: {
          ...this.serviceHeaders(),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ chargeId, ...options }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (response.status === 404)
        return { status: "not_found" };
      if (!response.ok) {
        return { status: "unavailable", error: `HTTP ${response.status}` };
      }
      const data = await response.json();
      return {
        status: "reversed",
        amount: data.amount,
        balance: data.balance,
        duplicate: data.duplicate
      };
    } catch (error) {
      return {
        status: "unavailable",
        error: error instanceof Error ? error.message : "reversal failed"
      };
    }
  }
  userHeaders(accessToken) {
    return {
      ...this.serviceHeaders(),
      Authorization: `Bearer ${accessToken}`
    };
  }
  serviceHeaders() {
    if (this.config.serviceApiKey) {
      return { "x-service-api-key": this.config.serviceApiKey };
    }
    return {};
  }
  async resilientFetch(url, init = {}) {
    let lastError;
    for (let attempt = 0;attempt <= REQUEST_RETRIES; attempt++) {
      try {
        const response = await fetch(url, {
          ...init,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        });
        if (response.status >= 500 && attempt < REQUEST_RETRIES) {
          lastError = new Error(`HTTP ${response.status}`);
          await this.backoff(attempt);
          continue;
        }
        return response;
      } catch (error) {
        lastError = error;
        if (attempt < REQUEST_RETRIES) {
          await this.backoff(attempt);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Request failed after retries");
  }
  backoff(attempt) {
    return new Promise((resolve) => {
      setTimeout(resolve, RETRY_BACKOFF_MS * 2 ** attempt);
    });
  }
}

// src/billing/noop.ts
class NoopBillingProvider {
  async getEntitlements(_entityType, _entityId, _productId, _accessToken) {
    return null;
  }
  async getEntitlementsResult(_entityType, _entityId, _productId, _accessToken) {
    return { status: "not_found" };
  }
  async checkEntitlement(_entityType, _entityId, _productId, _featureKey, _accessToken) {
    return null;
  }
  async getPrices(_appName) {
    return [];
  }
  async createCheckoutSession(_params) {
    throw new Error("Billing is not configured");
  }
  async createCheckoutWithWorkspace(_params) {
    throw new Error("Billing is not configured");
  }
  async getSubscription(_entityType, _entityId, _accessToken) {
    return null;
  }
  async listSubscriptions(_entityType, _entityId, _accessToken) {
    return [];
  }
  async getBillingPortalUrl(_entityType, _entityId, _productId, _returnUrl, _accessToken, _flow) {
    throw new Error("Billing is not configured");
  }
  async cancelSubscription(_entityType, _entityId, _accessToken) {
    throw new Error("Billing is not configured");
  }
  async renewSubscription(_entityType, _entityId, _accessToken) {}
  async getCreditBalance(_entityType, _entityId) {
    return null;
  }
  async getAccountCredit(_entityType, _entityId, _accessToken) {
    return null;
  }
  async checkCredits(_entityType, _entityId, _amount) {
    return { sufficient: false, balance: 0 };
  }
  async deductCredits(_entityType, _entityId, _amount, _options) {
    return { status: "unavailable", error: "Billing is not configured" };
  }
  async addCredits(_entityType, _entityId, _amount, _type, _options) {
    return null;
  }
  async reverseCharge(_entityType, _entityId, _chargeId) {
    return { status: "unavailable", error: "Billing is not configured" };
  }
  invalidateCache(_entityType, _entityId) {
    return 0;
  }
  clearCache() {}
  async healthCheck() {
    return { healthy: true, message: "noop" };
  }
  async close() {}
}

// src/billing/accountCredit.ts
var formatMinorAmount = (amount, currency, locale) => {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase()
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** digits);
};
var accountCreditDisplay = (accountCredit, locale) => {
  if (!accountCredit || typeof accountCredit.currency !== "string") {
    return { kind: "none" };
  }
  const { credit, due, currency } = accountCredit;
  const kind = Number.isFinite(credit) && credit > 0 ? "credit" : Number.isFinite(due) && due > 0 ? "due" : null;
  if (!kind)
    return { kind: "none" };
  const amount = kind === "credit" ? credit : due;
  try {
    return {
      kind,
      amount,
      currency,
      label: formatMinorAmount(amount, currency, locale)
    };
  } catch {
    return { kind: "none" };
  }
};
// src/billing/capResolver.ts
var DEFAULT_INCLUDED_CREDITS_KEY = "included_credits";
var DEFAULT_ENTITY_TYPE = "user";
var createEntitlementCapResolver = ({
  billing,
  productId,
  fallbackCredits,
  featureKey = DEFAULT_INCLUDED_CREDITS_KEY,
  entityType = DEFAULT_ENTITY_TYPE
}) => {
  return async (entityId) => {
    try {
      const response = await billing.getEntitlements(entityType, entityId, productId);
      if (!response)
        return fallbackCredits;
      const entitlement = response.entitlements.find((e) => e.featureKey === featureKey);
      const parsed = Number.parseInt(String(entitlement?.value ?? ""), 10);
      return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallbackCredits;
    } catch {
      return fallbackCredits;
    }
  };
};
var createStaticCapResolver = (capCredits) => async () => capCredits;
// src/billing/helpers.ts
var parseLimit = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) && (value >= 0 || value === -1) ? value : null;
  }
  if (typeof value !== "string")
    return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "")
    return null;
  if (normalized === "unlimited")
    return -1;
  return parseLimit(Number(normalized));
};
var tierValue = (entitlements, productId) => {
  const keys = productId ? [`${productId}:tier`, "tier"] : ["tier"];
  for (const key of keys) {
    const value = entitlements?.entitlements.find((e) => e.featureKey === key)?.value;
    if (typeof value === "string" && value.trim())
      return value.trim();
  }
  return null;
};
var tierFromEntitlements = (entitlements, {
  tiers,
  fallback,
  productId
}) => {
  const value = tierValue(entitlements, productId)?.toLowerCase();
  return tiers.find((tier) => tier === value) ?? fallback;
};
var isWithinLimit = (entitlements, featureKey, currentCount, defaultLimits) => {
  if (!entitlements) {
    const freeLimit = defaultLimits?.[featureKey]?.free;
    if (freeLimit === undefined || freeLimit === -1)
      return true;
    return currentCount < freeLimit;
  }
  const entitlement = entitlements.entitlements.find((e) => e.featureKey === featureKey);
  const explicit = parseLimit(entitlement?.value);
  if (explicit !== null) {
    return explicit === -1 || currentCount < explicit;
  }
  if (defaultLimits) {
    const tier = tierValue(entitlements) ?? "free";
    const limit = defaultLimits[featureKey]?.[tier];
    if (limit === undefined || limit === -1)
      return true;
    return currentCount < limit;
  }
  return true;
};
var CENTS_PER_CREDIT = 1;
var DEFAULT_CREDIT_COGS_MARKUP = 2;
var creditsFromCostCents = (costCents, markup = DEFAULT_CREDIT_COGS_MARKUP) => {
  if (!(costCents > 0) || !(markup > 0))
    return 0;
  return Math.ceil(costCents * markup / CENTS_PER_CREDIT);
};

// src/billing/creditDisplay.ts
var CENTS_PER_USD = 100;
var CREDITS_PER_USD = CENTS_PER_USD / CENTS_PER_CREDIT;
var DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;
var toDecimalText = (amountUsd) => {
  if (typeof amountUsd === "string")
    return amountUsd;
  if (!Number.isFinite(amountUsd)) {
    throw new TypeError(`Invalid USD amount: ${amountUsd}`);
  }
  const text = String(amountUsd);
  if (!/e/i.test(text))
    return text;
  return Number.isInteger(amountUsd) ? BigInt(amountUsd).toString() : amountUsd.toFixed(20);
};
var usdToCredits = (amountUsd, rounding) => {
  const text = toDecimalText(amountUsd);
  const match = DECIMAL_PATTERN.exec(text);
  if (!match) {
    throw new TypeError(`Invalid USD amount: ${JSON.stringify(text)}`);
  }
  const [, sign, whole, fraction = ""] = match;
  const units = BigInt(`${sign}${whole}${fraction}`);
  const numerator = units * BigInt(CENTS_PER_USD);
  const denominator = 10n ** BigInt(fraction.length) * BigInt(CENTS_PER_CREDIT);
  let credits = numerator / denominator;
  if (numerator % denominator !== 0n) {
    if (rounding === "floor" && numerator < 0n)
      credits -= 1n;
    if (rounding === "ceil" && numerator > 0n)
      credits += 1n;
  }
  if (credits > BigInt(Number.MAX_SAFE_INTEGER) || credits < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`USD amount out of range for credits: ${text}`);
  }
  return Number(credits);
};
var creditsFromBalanceUsd = (balanceUsd) => usdToCredits(balanceUsd, "floor");
var creditsFromChargeUsd = (chargeUsd) => usdToCredits(chargeUsd, "ceil");
var usdFromCredits = (credits) => {
  if (!Number.isInteger(credits)) {
    throw new TypeError(`Credits must be a whole number: ${credits}`);
  }
  if (!Number.isSafeInteger(credits)) {
    throw new RangeError(`Credits out of range: ${credits}`);
  }
  return credits * CENTS_PER_CREDIT / CENTS_PER_USD + 0;
};
var formatCredits = (credits, locale) => {
  if (!Number.isFinite(credits)) {
    throw new TypeError(`Invalid credits: ${credits}`);
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.floor(credits) + 0);
};
// src/billing/safePaymentWrite.ts
var BILLING_WRITE_FAILED_EVENT = "billing.write.failed";
async function safePaymentWrite(fn, opts) {
  if (!opts.idempotencyKey) {
    throw new Error(`safePaymentWrite(${opts.operation}) requires a non-empty idempotencyKey`);
  }
  try {
    return await fn();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("error", "billing", "payment write failed", {
      operation: opts.operation,
      idempotencyKey: opts.idempotencyKey,
      error: message,
      permission: isPermissionError(err),
      ...opts.context
    });
    if (opts.events) {
      await opts.events.emit({
        type: BILLING_WRITE_FAILED_EVENT,
        data: {
          operation: opts.operation,
          error: message,
          permission: isPermissionError(err),
          ...opts.context
        }
      }).catch((emitErr) => log("error", "billing", "failed to emit billing.write.failed alert", {
        operation: opts.operation,
        error: emitErr instanceof Error ? emitErr.message : String(emitErr)
      }));
    }
    if (opts.onError) {
      await opts.onError(err);
    }
    throw err;
  }
}
function isPermissionError(err) {
  const e = err;
  if (e?.type === "StripePermissionError")
    return true;
  if (typeof e?.name === "string" && e.name.includes("PermissionError")) {
    return true;
  }
  return e?.statusCode === 403 || e?.status === 403 || e?.httpStatusCode === 403;
}
async function probeWriteScope(probe, opts) {
  try {
    await probe();
    return { ok: true };
  } catch (err) {
    if (isPermissionError(err)) {
      log("error", "billing", "key-scope probe: write scope MISSING", {
        operation: opts?.operation
      });
      return { ok: false, permission: true };
    }
    const message = err instanceof Error ? err.message : String(err);
    const e = err;
    if (e?.statusCode === 400 || e?.status === 400)
      return { ok: true };
    return { ok: false, permission: false, error: message };
  }
}
// src/billing/spendBreaker.ts
var utcDayKey = (nowMs) => new Date(nowMs).toISOString().slice(0, 10);
var createSpendBreaker = (ceilingCents) => {
  let day = "";
  let cents = 0;
  const rollover = (nowMs) => {
    const key = utcDayKey(nowMs);
    if (key !== day) {
      day = key;
      cents = 0;
    }
  };
  const now = () => Date.now();
  return {
    async spentTodayCents(nowMs = now()) {
      rollover(nowMs);
      return cents;
    },
    async record(amount, nowMs = now()) {
      rollover(nowMs);
      if (amount > 0)
        cents += amount;
    },
    async isTripped(nowMs = now()) {
      if (ceilingCents <= 0)
        return false;
      rollover(nowMs);
      return cents >= ceilingCents;
    }
  };
};

// src/billing/index.ts
var createBillingProvider = (config) => {
  if (!("provider" in config) || config.provider === "noop") {
    return new NoopBillingProvider;
  }
  if (config.provider === "aether") {
    if (!config.baseUrl) {
      throw new Error("AetherBillingProvider requires baseUrl in config");
    }
    if (!config.appId) {
      throw new Error("AetherBillingProvider requires appId in config");
    }
    return new AetherBillingProvider({
      ...config,
      baseUrl: config.baseUrl,
      appId: config.appId
    });
  }
  const _exhaustive = config;
  throw new Error(`Unknown billing provider: ${_exhaustive}`);
};
export {
  AetherBillingProvider,
  BILLING_WRITE_FAILED_EVENT,
  CENTS_PER_CREDIT,
  CREDITS_PER_USD,
  DEFAULT_CREDIT_COGS_MARKUP,
  NoopBillingProvider,
  accountCreditDisplay,
  createBillingProvider,
  createEntitlementCapResolver,
  createSpendBreaker,
  createStaticCapResolver,
  creditsFromBalanceUsd,
  creditsFromChargeUsd,
  creditsFromCostCents,
  formatCredits,
  formatMinorAmount,
  isPermissionError,
  isWithinLimit,
  probeWriteScope,
  safePaymentWrite,
  tierFromEntitlements,
  usdFromCredits,
  utcDayKey
};
