import { CircuitBreaker } from "../util/circuitBreaker";
import { log } from "../util/log";

import type {
  EmailAttachment,
  EmailParams,
  EmailRecipientResult,
  EmailResult,
  NotificationProvider,
} from "./interface";

type HeraldNotificationProviderConfig = {
  /** Herald API key */
  apiKey?: string;
  /** Herald API base URL (no trailing slash) */
  apiUrl?: string;
  /** Default sender email address */
  defaultFrom?: string;
  /** Circuit breaker failure threshold */
  circuitBreakerThreshold?: number;
  /** Circuit breaker cooldown in milliseconds */
  circuitBreakerCooldownMs?: number;
  /** Max retries on a transient failure (network or 5xx). Defaults to 2. */
  maxRetries?: number;
  /** Base delay for exponential backoff between retries, ms. Defaults to 200. */
  retryBaseDelayMs?: number;
};

/** HTTP error from Herald carrying the response status for retry decisions. */
class HeraldHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ValidatedHeraldConfig = HeraldNotificationProviderConfig & {
  apiKey: string;
  apiUrl: string;
  defaultFrom: string;
};

/** An attachment as Herald's `POST /messages` endpoint accepts it. */
type HeraldAttachment = {
  filename: string;
  /** Base64-encoded file content */
  content: string;
  contentType?: string;
  contentId?: string;
};

/** Request body accepted by the Herald `POST /messages` endpoint. */
type HeraldMessageBody = {
  to: string;
  from: string;
  subject: string;
  html: string;
  text?: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: HeraldAttachment[];
  category?: string;
};

/** Answer from the Herald `POST /messages` endpoint. */
type HeraldSendResponse = {
  /** Message id; null when the send was skipped */
  id?: string | null;
  /** `queued`, `scheduled`, or `skipped` */
  status?: string;
  /** Why a send was skipped, e.g. `category_unsubscribed` */
  reason?: string;
  /** A categorized send's one-click unsubscribe link for its recipient */
  unsubscribeUrl?: string;
};

/**
 * The extra result fields of a categorized send: every recipient's outcome,
 * whether all of them were skipped, and the unsubscribe link of a single sent
 * recipient
 */
const categorizedResult = (
  outcomes: EmailRecipientResult[],
): Pick<EmailResult, "recipients" | "skipped" | "unsubscribeUrl"> => {
  const [only] = outcomes;

  return {
    recipients: outcomes,
    ...(outcomes.length > 0 &&
    outcomes.every((outcome) => outcome.status === "skipped")
      ? { skipped: true }
      : {}),
    ...(outcomes.length === 1 && only?.unsubscribeUrl
      ? { unsubscribeUrl: only.unsubscribeUrl }
      : {}),
  };
};

/**
 * Convert attachments to Herald's wire shape, base64-encoding raw bytes. A
 * string is taken as already base64-encoded and passed through; Herald
 * validates it (and the count, size, filename, and file type) at its boundary.
 */
const toHeraldAttachments = (
  attachments: EmailAttachment[],
): HeraldAttachment[] =>
  attachments.map((attachment) => ({
    filename: attachment.filename,
    content:
      typeof attachment.content === "string"
        ? attachment.content
        : Buffer.from(
            attachment.content.buffer,
            attachment.content.byteOffset,
            attachment.content.byteLength,
          ).toString("base64"),
    ...(attachment.contentType ? { contentType: attachment.contentType } : {}),
    ...(attachment.contentId ? { contentId: attachment.contentId } : {}),
  }));

/**
 * Extract a bare email address from an RFC 5322 address. Herald validates the
 * recipient fields (`to`/`cc`/`bcc`/`replyTo`) as bare emails, so strip any
 * display name down to the address inside the angle brackets. `from` is left
 * intact: Herald accepts a `Name <email>` display form there and renders the
 * display name in the From header.
 */
const toBareEmail = (address: string): string => {
  const match = address.match(/<([^>]+)>/);
  return (match ? match[1] : address).trim();
};

/**
 * Herald notification provider.
 * Sends transactional emails via the self-hosted Herald API.
 *
 * Unlike events providers, send failures return `{ success: false }` instead of
 * throwing so a failed email never crashes a request handler.
 */
class HeraldNotificationProvider implements NotificationProvider {
  private readonly config: ValidatedHeraldConfig;
  private readonly circuitBreaker: CircuitBreaker;

  constructor(config: ValidatedHeraldConfig) {
    this.config = config;
    this.circuitBreaker = new CircuitBreaker({
      threshold: config.circuitBreakerThreshold,
      cooldownMs: config.circuitBreakerCooldownMs,
      label: "herald-notifications",
    });
  }

  async sendEmail(params: EmailParams): Promise<EmailResult> {
    try {
      // Herald accepts a single recipient per message, so fan out one request
      // per recipient and treat the send as successful only if all succeed
      const recipients = Array.isArray(params.to) ? params.to : [params.to];

      let lastMessageId: string | undefined;
      // Each recipient's outcome, reported for a categorized send: Herald
      // skips a recipient who unsubscribed from the category and mints each
      // recipient's own unsubscribe link
      const outcomes: EmailRecipientResult[] = [];

      // Encode once, not per recipient: every recipient receives the same files
      const attachments = params.attachments?.length
        ? toHeraldAttachments(params.attachments)
        : undefined;

      for (const [index, recipient] of recipients.entries()) {
        const to = toBareEmail(recipient);
        const body: HeraldMessageBody = {
          to,
          // Pass `from` through so a `Name <email>` display name survives to the
          // From header; Herald parses the bare address for the envelope itself
          from: params.from ?? this.config.defaultFrom,
          subject: params.subject,
          // Herald requires a non-empty html part; for plain-text bodies we set
          // both html and text so the text part is preserved, and an html body
          // carries its plain-text alternative when the caller gives one
          html: params.body,
          ...(params.html
            ? params.text
              ? { text: params.text }
              : {}
            : { text: params.body }),
          ...(params.replyTo ? { replyTo: toBareEmail(params.replyTo) } : {}),
          ...(params.headers ? { headers: params.headers } : {}),
          ...(attachments ? { attachments } : {}),
          // cc/bcc attach to the first message only, so a multi-recipient
          // fan-out does not send the same copy to each cc/bcc address
          ...(index === 0 && params.cc?.length
            ? { cc: params.cc.map(toBareEmail) }
            : {}),
          ...(index === 0 && params.bcc?.length
            ? { bcc: params.bcc.map(toBareEmail) }
            : {}),
          ...(params.category !== undefined
            ? { category: params.category }
            : {}),
        };

        const sent = await this.circuitBreaker.execute(async () =>
          this.#postWithRetry(body),
        );

        // A recipient who unsubscribed from the category: Herald sent nothing,
        // which is the intended outcome, not a failure
        if (sent.status === "skipped") {
          outcomes.push({
            to,
            status: "skipped",
            ...(sent.reason ? { reason: sent.reason } : {}),
          });
          continue;
        }

        lastMessageId = sent.id ?? undefined;
        outcomes.push({
          to,
          status: "sent",
          ...(lastMessageId ? { messageId: lastMessageId } : {}),
          ...(sent.unsubscribeUrl
            ? { unsubscribeUrl: sent.unsubscribeUrl }
            : {}),
        });

        // A Herald without categories drops the field and sends the body with
        // its `{{unsubscribeUrl}}` tag unfilled, so say so loudly
        if (params.category !== undefined && !sent.unsubscribeUrl)
          log("warn", "notifications", "email category not applied", {
            messageId: lastMessageId,
            category: params.category,
          });
      }

      const skippedCount = outcomes.filter(
        (outcome) => outcome.status === "skipped",
      ).length;

      // Never log recipient addresses (PII): the count and Herald's message id
      // are enough to correlate a send with Herald's own delivery records
      log(
        "info",
        "notifications",
        recipients.length > 0 && skippedCount === recipients.length
          ? "email skipped"
          : "email sent",
        {
          messageId: lastMessageId,
          recipientCount: recipients.length,
          ...(params.category !== undefined
            ? { category: params.category, skippedCount }
            : {}),
        },
      );

      return {
        success: true,
        messageId: lastMessageId,
        ...(params.category !== undefined ? categorizedResult(outcomes) : {}),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";

      log("error", "notifications", "email send failed", {
        error: message,
      });

      return { success: false, error: message };
    }
  }

  async sendEmailBatch(params: EmailParams[]): Promise<EmailResult[]> {
    // Herald has no native batch endpoint, so send each email individually
    return Promise.all(params.map((p) => this.sendEmail(p)));
  }

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    return {
      healthy: !this.circuitBreaker.isOpen(),
      message: this.circuitBreaker.isOpen() ? "circuit open" : "OK",
    };
  }

  /**
   * POST a message, retrying transient failures with exponential backoff.
   *
   * Retries a network error or a 5xx (Herald briefly down / overloaded), but
   * never a 4xx: a 422 (suppressed recipient, unverified sending domain) or a
   * 400 (bad request) is permanent and retrying would only waste calls. The
   * circuit breaker wraps this, so a fully-exhausted retry counts as one
   * failure toward opening the circuit.
   */
  async #postWithRetry(body: HeraldMessageBody): Promise<HeraldSendResponse> {
    const maxRetries = this.config.maxRetries ?? DEFAULT_MAX_RETRIES;
    const baseDelay =
      this.config.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.#postMessage(body);
      } catch (error) {
        const status =
          error instanceof HeraldHttpError ? error.status : undefined;
        // transient = network error (no status) or any 5xx
        const transient = status === undefined || status >= 500;

        if (!transient || attempt >= maxRetries) throw error;

        await sleep(baseDelay * 2 ** attempt);
      }
    }
  }

  /**
   * POST a single message to Herald.
   * @returns Herald's answer: the message id and status, or a skip
   * @throws {HeraldHttpError} When Herald responds with a non-2xx status
   */
  async #postMessage(body: HeraldMessageBody): Promise<HeraldSendResponse> {
    const response = await fetch(`${this.config.apiUrl}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = await response
        .json()
        .then((data: { error?: string }) => data.error)
        .catch(() => undefined);

      throw new HeraldHttpError(
        `Herald responded ${response.status}${detail ? `: ${detail}` : ""}`,
        response.status,
      );
    }

    return (await response.json()) as HeraldSendResponse;
  }
}

export type { HeraldNotificationProviderConfig };
export { HeraldNotificationProvider };
