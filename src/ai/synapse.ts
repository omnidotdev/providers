/**
 * Shared client for the Synapse AI router's Anthropic-compatible
 * `POST {baseUrl}/v1/messages` endpoint.
 *
 * Synapse is the Omni AI gateway: it holds provider keys and enforces budgets,
 * rate limits, and usage metering (billed via Aether), so a product never holds
 * a raw provider key. This is the one blessed `/v1/messages` wrapper for the
 * fleet, the text/LLM backend of the generation capability. Consumers (facet,
 * keystone, creator) converge on it instead of each hand-rolling a client.
 *
 * It uses the global `fetch` (no SDK, no node imports) so it is trivially
 * mockable, and it never lets provider/transport detail reach the caller: a
 * failure throws a {@link SynapseRequestError} with a generic message for the
 * caller to log server-side and surface as a safe message. The error carries
 * the gateway's HTTP `status` so a product can map it onto its own UX (e.g.
 * 402 insufficient credits to an out-of-credits prompt, 503 to unavailable).
 * A per-request key (BYOK) overrides the configured key and is the only path a
 * caller's own key ever takes.
 *
 * A call can offer the model tools: the result then carries the model's
 * `tool_use` blocks and a `tool_use` stop reason, and the caller runs the
 * tools and sends `tool_result` blocks back in the next call, one model step
 * per call (an agent loop the caller drives)
 */

/**
 * A failed Synapse call. `message` stays generic (`synapse request failed: ...`)
 * and never carries provider detail. `status` is the gateway's HTTP status for
 * a non-2xx response (e.g. 402 insufficient credits, 503 unavailable), or
 * `undefined` for a transport failure, timeout, or missing key
 */
export class SynapseRequestError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "SynapseRequestError";
    this.status = status;
  }
}

/** A text block within a multimodal message. */
export interface SynapseTextBlock {
  type: "text";
  text: string;
}

/** Media types Synapse/Anthropic accept for an inline base64 image. */
export type SynapseImageMediaType =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "image/gif";

/**
 * An inline image block within a multimodal message. `data` is raw base64 (no
 * `data:` URI prefix), matching the Anthropic `/v1/messages` image source shape
 */
export interface SynapseImageBlock {
  type: "image";
  source: {
    type: "base64";
    media_type: SynapseImageMediaType;
    data: string;
  };
}

/** One content block of a multimodal message. */
export type SynapseContentBlock = SynapseTextBlock | SynapseImageBlock;

/**
 * The model asking to call a tool. It arrives in a result's `content` and goes
 * back unchanged in the assistant turn that precedes its
 * {@link SynapseToolResultBlock}
 */
export interface SynapseToolUseBlock {
  type: "tool_use";
  /** Id the matching tool result refers to */
  id: string;
  /** The tool to call, one of the request's `tools` */
  name: string;
  /**
   * Arguments as the model wrote them. Validate them against the tool's
   * schema before running the tool
   */
  input: Record<string, unknown>;
}

/**
 * The outcome of a tool call, sent in the user turn after the assistant turn
 * that asked for it. `content` is text only (the gateway accepts no blocks
 * here), so serialize a structured result, e.g. as JSON. The gateway does not
 * pass `is_error` on to the model yet, so a failed call should also say it
 * failed in `content`
 */
export interface SynapseToolResultBlock {
  type: "tool_result";
  /** The {@link SynapseToolUseBlock.id} this answers */
  tool_use_id: string;
  content?: string;
  is_error?: boolean;
}

/** One content block of a conversation turn */
export type SynapseMessageBlock =
  | SynapseContentBlock
  | SynapseToolUseBlock
  | SynapseToolResultBlock;

/**
 * A single Anthropic-style conversation turn. `content` is a plain string for a
 * text-only turn, or an array of blocks: text and inline images (e.g. a render
 * handed to a vision model), an assistant turn's tool calls, or a user turn's
 * tool results. Turns are passed through to `/v1/messages` unchanged, except
 * that a turn carrying tool results is sent as one turn per result (see
 * {@link SynapseMessagesInput.messages})
 */
export interface SynapseMessage {
  role: "user" | "assistant";
  content: string | SynapseMessageBlock[];
}

/** A tool the model may call, in the Anthropic `/v1/messages` shape */
export interface SynapseTool {
  /** Name the model calls the tool by */
  name: string;
  /** What the tool does and when to use it, for the model */
  description?: string;
  /** JSON Schema (an object schema) for the tool's input */
  input_schema: Record<string, unknown>;
}

/** A content block of a result: text, or a tool the model wants to call */
export type SynapseResponseBlock = SynapseTextBlock | SynapseToolUseBlock;

/** Spend rate for a model in US cents per million tokens. */
export interface SynapseModelRate {
  inputCentsPerMTok: number;
  outputCentsPerMTok: number;
}

/** Token usage for a call, with cost in US cents when it can be determined. */
export interface SynapseUsage {
  inputTokens: number;
  outputTokens: number;
  /**
   * Real (pre-markup) model spend for this call in US cents, possibly
   * fractional: the gateway's reported provider cost when present, else
   * estimated from tokens when a rate is configured, else null (unknown).
   * Feeds real-cents spend breakers, never billing
   */
  costCents: number | null;
  /**
   * Retail amount the gateway charged for this call in US dollars (after the
   * product margin), or null when the gateway reported none (e.g. no billing
   * identity). Zero for a BYOK call
   */
  chargedUsd: number | null;
  /** {@link chargedUsd} in display credits ($0.01 each), or null */
  credits: number | null;
}

/**
 * Response headers carrying the gateway's per-call cost (non-streaming calls).
 * Amounts are decimal strings in US dollars, except credits
 */
export const SYNAPSE_COST_HEADERS = {
  /** Retail amount charged, after the product margin */
  chargedUsd: "x-synapse-cost-usd",
  /** {@link SYNAPSE_COST_HEADERS.chargedUsd} in credits ($0.01 each) */
  credits: "x-synapse-credits",
  /** Upstream provider cost before the margin (real spend) */
  providerCostUsd: "x-synapse-provider-cost-usd",
} as const;

/**
 * Response header naming the gateway's charges for a non-streaming managed
 * call: the idempotency keys of the debits it settled against the caller's
 * billing account, comma-separated (a cascade bills each attempt it made). A
 * product refunds a call it could not use by these ids. Absent when nothing
 * was charged (BYOK, a zero cost, an included-allowance product, or a
 * settlement that failed)
 */
export const SYNAPSE_CHARGE_HEADER = "x-synapse-charge-id";

/** A finite, non-negative number from a cost header, else null */
const costHeader = (headers: Headers, name: string): number | null => {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
};

/** The result of a messages call: concatenated text plus usage. */
export interface SynapseResult {
  /** The text blocks of {@link content}, concatenated */
  text: string;
  /**
   * The response's text and tool use blocks, in order. Send them back as the
   * next call's assistant turn (`{ role: "assistant", content }`), followed
   * by a user turn with a {@link SynapseToolResultBlock} for each tool use.
   * Blank text blocks are left out, since a request may not carry them, so
   * this is empty when the model said nothing
   */
  content: SynapseResponseBlock[];
  usage: SynapseUsage;
  /**
   * The model that actually served the call, as the gateway reports it (it
   * may differ from the requested model, e.g. a free account held to its
   * product's free model, or a failover), or null when not reported
   */
  model: string | null;
  /**
   * Why generation stopped, or null when not reported: `end_turn` (done),
   * `tool_use` (the model wants the tool calls in {@link content} run),
   * `max_tokens` (the output was cut off, any tool call in it may be
   * incomplete). The gateway reports a refusal as `end_turn`
   */
  stopReason: string | null;
  /**
   * The gateway's charges for this call ({@link SYNAPSE_CHARGE_HEADER}), in
   * settlement order; empty when nothing was charged
   */
  chargeIds: string[];
  /**
   * The first of {@link chargeIds}, or null
   * @deprecated A call can settle more than one charge; use `chargeIds`
   */
  chargeId: string | null;
}

/**
 * Request header carrying the end user's Omni access token, from which Synapse
 * reads their "Help improve Omni's AI" choice
 */
export const SYNAPSE_USER_TOKEN_HEADER = "x-omni-user-token";

export interface SynapseClientConfig {
  /** Synapse gateway base URL (e.g. https://gateway.synapse.omni.dev), no trailing slash required. */
  baseUrl: string;
  /** Default (managed/server) key, used when a call carries no per-request key. */
  apiKey?: string;
  /**
   * Model id passed through to Synapse (provider-prefixed, e.g.
   * anthropic/claude-sonnet-5-5, which replaces the retired Sonnet 4.5 per
   * https://platform.claude.com/docs/en/about-claude/model-deprecations)
   */
  model: string;
  /** Rate for the active model, used to estimate cost when Synapse does not report one. */
  rate?: SynapseModelRate;
  /** Anthropic API version header, defaults to 2023-06-01. */
  anthropicVersion?: string;
  /** Request timeout in milliseconds; no timeout when unset. */
  timeoutMs?: number;
  /** Injectable fetch, defaults to the global. */
  fetchImpl?: typeof fetch;
}

/** Input for a single messages call. */
export interface SynapseMessagesInput {
  /** System prompt. */
  system: string;
  /**
   * Conversation turns. A turn carrying tool results is sent as one turn per
   * result (other blocks beside them keep their order in turns of their own):
   * the gateway keeps a single tool result per turn, and consecutive turns of
   * one role reach the model as one turn
   */
  messages: SynapseMessage[];
  /**
   * Tools the model may call. The model always chooses whether to call one
   * (`tool_choice` `auto`), since current models reject a forced choice. Only
   * `name`, `description`, and `input_schema` are sent
   */
  tools?: SynapseTool[];
  /** Output token ceiling for this call. */
  maxTokens: number;
  /** Per-request key (BYOK), used instead of the configured key when present. */
  apiKey?: string;
  /**
   * The signed-in end user's own Omni (Gatekeeper) access token, sent as
   * `x-omni-user-token`. Synapse verifies it and, only when the user turned on
   * "Help improve Omni's AI", keeps this call's prompt and output for training
   * Omni's own models. Pass it for every call made on a user's behalf; omit it
   * for system calls. It never authenticates the call (the key does)
   */
  userToken?: string;
  /**
   * Anthropic `output_config`, passed through unchanged: `format` (a JSON
   * schema the response must follow, i.e. structured output) and `effort`
   */
  outputConfig?: Record<string, unknown>;
}

export interface SynapseClient {
  /**
   * Call `/v1/messages` once (one model step); returns the text, the content
   * blocks (including any tool calls), the stop reason, and usage
   */
  messages(input: SynapseMessagesInput): Promise<SynapseResult>;
}

/** Only the response fields read here (Anthropic-compatible). */
interface AnthropicResponseBody {
  model?: string;
  stop_reason?: string | null;
  content?: {
    type?: string;
    text?: string;
    id?: unknown;
    name?: unknown;
    input?: unknown;
  }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

/** Estimate spend in US cents from token counts and a per-model rate. */
export const estimateSynapseCostCents = (
  inputTokens: number,
  outputTokens: number,
  rate: SynapseModelRate,
): number =>
  (inputTokens / 1_000_000) * rate.inputCentsPerMTok +
  (outputTokens / 1_000_000) * rate.outputCentsPerMTok;

/** Whether a value is a plain JSON object */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The turns as sent to the gateway: each tool result in a turn of its own.
 * The gateway keeps only the last tool result of a turn and drops every other
 * block beside it, so a turn answering parallel tool calls would lose results
 */
const toGatewayMessages = (messages: SynapseMessage[]): SynapseMessage[] =>
  messages.flatMap((message) => {
    const { role, content } = message;
    if (
      typeof content === "string" ||
      !content.some((block) => block.type === "tool_result")
    ) {
      return [message];
    }

    const turns: SynapseMessage[] = [];
    let run: SynapseMessageBlock[] = [];
    for (const block of content) {
      if (block.type !== "tool_result") {
        run.push(block);
        continue;
      }
      if (run.length > 0) turns.push({ role, content: run });
      run = [];
      turns.push({ role, content: [block] });
    }
    if (run.length > 0) turns.push({ role, content: run });
    return turns;
  });

/** A tool as sent to the gateway, only the fields it reads */
const toGatewayTool = ({ name, description, input_schema }: SynapseTool) => ({
  name,
  ...(description !== undefined && { description }),
  input_schema,
});

/** The response's text and tool use blocks, ready to send back as a turn */
const responseBlocks = (
  content: AnthropicResponseBody["content"],
): SynapseResponseBlock[] => {
  const blocks: SynapseResponseBlock[] = [];
  for (const block of content ?? []) {
    if (
      block.type === "text" &&
      typeof block.text === "string" &&
      block.text.trim() !== ""
    ) {
      blocks.push({ type: "text", text: block.text });
    } else if (
      block.type === "tool_use" &&
      typeof block.id === "string" &&
      typeof block.name === "string"
    ) {
      blocks.push({
        type: "tool_use",
        id: block.id,
        name: block.name,
        input: isRecord(block.input) ? block.input : {},
      });
    }
  }
  return blocks;
};

/**
 * Create a Synapse client bound to a base URL, model, and optional default key.
 * The returned client's `messages` call accepts a per-request BYOK key override
 */
export const createSynapseClient = (
  config: SynapseClientConfig,
): SynapseClient => {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetchImpl ?? fetch;
  const anthropicVersion = config.anthropicVersion ?? "2023-06-01";

  return {
    async messages(input: SynapseMessagesInput): Promise<SynapseResult> {
      const key = input.apiKey ?? config.apiKey;
      if (!key) {
        // the managed path must be gated before here, this guards misuse
        throw new SynapseRequestError(
          "synapse request failed: no api key available",
        );
      }

      const controller = new AbortController();
      const timeout = config.timeoutMs
        ? setTimeout(() => controller.abort(), config.timeoutMs)
        : undefined;

      let res: Response;
      try {
        res = await doFetch(`${baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": key,
            authorization: `Bearer ${key}`,
            "anthropic-version": anthropicVersion,
            ...(input.userToken && {
              [SYNAPSE_USER_TOKEN_HEADER]: input.userToken,
            }),
          },
          body: JSON.stringify({
            model: config.model,
            max_tokens: input.maxTokens,
            system: input.system,
            messages: toGatewayMessages(input.messages),
            ...(input.tools && input.tools.length > 0
              ? {
                  tools: input.tools.map(toGatewayTool),
                  tool_choice: { type: "auto" },
                }
              : {}),
            ...(input.outputConfig && { output_config: input.outputConfig }),
          }),
          signal: controller.signal,
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : "transport error";
        throw new SynapseRequestError(`synapse request failed: ${reason}`);
      } finally {
        if (timeout) clearTimeout(timeout);
      }

      if (!res.ok) {
        throw new SynapseRequestError(
          `synapse request failed: status ${res.status}`,
          res.status,
        );
      }

      const data = (await res.json()) as AnthropicResponseBody;

      const text = (data.content ?? [])
        .filter(
          (block) => block.type === "text" && typeof block.text === "string",
        )
        .map((block) => block.text)
        .join("");

      const inputTokens = data.usage?.input_tokens ?? 0;
      const outputTokens = data.usage?.output_tokens ?? 0;

      // The gateway reports what the call actually cost, including any model
      // it failed over or escalated to, so a reported cost always wins over
      // the list-rate estimate
      const providerCostUsd = costHeader(
        res.headers,
        SYNAPSE_COST_HEADERS.providerCostUsd,
      );
      const costCents =
        providerCostUsd !== null
          ? providerCostUsd * 100
          : config.rate
            ? estimateSynapseCostCents(inputTokens, outputTokens, config.rate)
            : null;
      const chargedUsd = costHeader(
        res.headers,
        SYNAPSE_COST_HEADERS.chargedUsd,
      );
      const credits = costHeader(res.headers, SYNAPSE_COST_HEADERS.credits);

      const chargeIds = (res.headers.get(SYNAPSE_CHARGE_HEADER) ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);

      return {
        text,
        content: responseBlocks(data.content),
        usage: { inputTokens, outputTokens, costCents, chargedUsd, credits },
        model:
          typeof data.model === "string" && data.model.trim()
            ? data.model.trim()
            : null,
        stopReason:
          typeof data.stop_reason === "string" ? data.stop_reason : null,
        chargeIds,
        chargeId: chargeIds[0] ?? null,
      };
    },
  };
};
