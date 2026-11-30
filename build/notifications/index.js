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

// src/notifications/herald.ts
class HeraldHttpError extends Error {
  status;
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
var DEFAULT_MAX_RETRIES = 2;
var DEFAULT_RETRY_BASE_DELAY_MS = 200;
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var categorizedResult = (outcomes) => {
  const [only] = outcomes;
  return {
    recipients: outcomes,
    ...outcomes.length > 0 && outcomes.every((outcome) => outcome.status === "skipped") ? { skipped: true } : {},
    ...outcomes.length === 1 && only?.unsubscribeUrl ? { unsubscribeUrl: only.unsubscribeUrl } : {}
  };
};
var toHeraldAttachments = (attachments) => attachments.map((attachment) => ({
  filename: attachment.filename,
  content: typeof attachment.content === "string" ? attachment.content : Buffer.from(attachment.content.buffer, attachment.content.byteOffset, attachment.content.byteLength).toString("base64"),
  ...attachment.contentType ? { contentType: attachment.contentType } : {},
  ...attachment.contentId ? { contentId: attachment.contentId } : {}
}));
var toBareEmail = (address) => {
  const match = address.match(/<([^>]+)>/);
  return (match ? match[1] : address).trim();
};

class HeraldNotificationProvider {
  config;
  circuitBreaker;
  constructor(config) {
    this.config = config;
    this.circuitBreaker = new CircuitBreaker({
      threshold: config.circuitBreakerThreshold,
      cooldownMs: config.circuitBreakerCooldownMs,
      label: "herald-notifications"
    });
  }
  async sendEmail(params) {
    try {
      const recipients = Array.isArray(params.to) ? params.to : [params.to];
      let lastMessageId;
      const outcomes = [];
      const attachments = params.attachments?.length ? toHeraldAttachments(params.attachments) : undefined;
      for (const [index, recipient] of recipients.entries()) {
        const to = toBareEmail(recipient);
        const body = {
          to,
          from: params.from ?? this.config.defaultFrom,
          subject: params.subject,
          html: params.body,
          ...params.html ? params.text ? { text: params.text } : {} : { text: params.body },
          ...params.replyTo ? { replyTo: toBareEmail(params.replyTo) } : {},
          ...params.headers ? { headers: params.headers } : {},
          ...attachments ? { attachments } : {},
          ...index === 0 && params.cc?.length ? { cc: params.cc.map(toBareEmail) } : {},
          ...index === 0 && params.bcc?.length ? { bcc: params.bcc.map(toBareEmail) } : {},
          ...params.category !== undefined ? { category: params.category } : {}
        };
        const sent = await this.circuitBreaker.execute(async () => this.#postWithRetry(body));
        if (sent.status === "skipped") {
          outcomes.push({
            to,
            status: "skipped",
            ...sent.reason ? { reason: sent.reason } : {}
          });
          continue;
        }
        lastMessageId = sent.id ?? undefined;
        outcomes.push({
          to,
          status: "sent",
          ...lastMessageId ? { messageId: lastMessageId } : {},
          ...sent.unsubscribeUrl ? { unsubscribeUrl: sent.unsubscribeUrl } : {}
        });
        if (params.category !== undefined && !sent.unsubscribeUrl)
          log("warn", "notifications", "email category not applied", {
            messageId: lastMessageId,
            category: params.category
          });
      }
      const skippedCount = outcomes.filter((outcome) => outcome.status === "skipped").length;
      log("info", "notifications", recipients.length > 0 && skippedCount === recipients.length ? "email skipped" : "email sent", {
        messageId: lastMessageId,
        recipientCount: recipients.length,
        ...params.category !== undefined ? { category: params.category, skippedCount } : {}
      });
      return {
        success: true,
        messageId: lastMessageId,
        ...params.category !== undefined ? categorizedResult(outcomes) : {}
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      log("error", "notifications", "email send failed", {
        error: message
      });
      return { success: false, error: message };
    }
  }
  async sendEmailBatch(params) {
    return Promise.all(params.map((p) => this.sendEmail(p)));
  }
  async healthCheck() {
    return {
      healthy: !this.circuitBreaker.isOpen(),
      message: this.circuitBreaker.isOpen() ? "circuit open" : "OK"
    };
  }
  async#postWithRetry(body) {
    const maxRetries = this.config.maxRetries ?? DEFAULT_MAX_RETRIES;
    const baseDelay = this.config.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
    for (let attempt = 0;; attempt++) {
      try {
        return await this.#postMessage(body);
      } catch (error) {
        const status = error instanceof HeraldHttpError ? error.status : undefined;
        const transient = status === undefined || status >= 500;
        if (!transient || attempt >= maxRetries)
          throw error;
        await sleep(baseDelay * 2 ** attempt);
      }
    }
  }
  async#postMessage(body) {
    const response = await fetch(`${this.config.apiUrl}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      const detail = await response.json().then((data) => data.error).catch(() => {
        return;
      });
      throw new HeraldHttpError(`Herald responded ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
    }
    return await response.json();
  }
}

// src/notifications/noop.ts
class NoopNotificationProvider {
  async sendEmail(_params) {
    return { success: true, messageId: crypto.randomUUID() };
  }
  async sendEmailBatch(params) {
    return params.map(() => ({
      success: true,
      messageId: crypto.randomUUID()
    }));
  }
  async healthCheck() {
    return { healthy: true, message: "noop" };
  }
  async close() {}
}

// src/notifications/index.ts
var createNotificationProvider = (config) => {
  if (!("provider" in config) || config.provider === "noop") {
    return new NoopNotificationProvider;
  }
  if (config.provider === "herald") {
    if (!config.apiKey) {
      throw new Error("HeraldNotificationProvider requires apiKey in config");
    }
    if (!config.apiUrl) {
      throw new Error("HeraldNotificationProvider requires apiUrl in config");
    }
    if (!config.defaultFrom) {
      throw new Error("HeraldNotificationProvider requires defaultFrom in config");
    }
    return new HeraldNotificationProvider({
      ...config,
      apiKey: config.apiKey,
      apiUrl: config.apiUrl,
      defaultFrom: config.defaultFrom
    });
  }
  const _exhaustive = config;
  throw new Error(`Unknown notification provider: ${_exhaustive}`);
};
export {
  HeraldNotificationProvider,
  NoopNotificationProvider,
  createNotificationProvider
};
