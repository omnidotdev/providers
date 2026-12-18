import { describe, expect, test } from "bun:test";

import {
  SYNAPSE_CHARGE_HEADER,
  SynapseRequestError,
  createSynapseClient,
  estimateSynapseCostCents,
} from "./synapse";

import type {
  SynapseMessage,
  SynapseResponseBlock,
  SynapseTool,
  SynapseToolResultBlock,
} from "./synapse";

/** Build a fetch stub recording calls and returning a scripted response. */
const makeFetch = (res: {
  ok?: boolean;
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  throws?: boolean;
}): {
  fetchImpl: typeof fetch;
  calls: { url: string; init?: RequestInit }[];
} => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (res.throws) throw new Error("network down");
    return {
      ok: res.ok ?? true,
      status: res.status ?? 200,
      headers: new Headers(res.headers ?? {}),
      json: async () => res.body ?? {},
    } as Response;
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
};

const OK_BODY = {
  content: [
    { type: "text", text: "hello " },
    { type: "tool_use" },
    { type: "text", text: "world" },
  ],
  usage: { input_tokens: 100, output_tokens: 50 },
};

describe("createSynapseClient.messages", () => {
  test("posts to /v1/messages with the model, system, messages, and cap", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://gateway.synapse.example.com/",
      apiKey: "server-key",
      model: "anthropic/claude-sonnet-5-5",
      fetchImpl,
    });

    await client.messages({
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      maxTokens: 2048,
    });

    expect(calls[0]!.url).toBe(
      "https://gateway.synapse.example.com/v1/messages",
    );
    const init = calls[0]!.init!;
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("server-key");
    expect(headers.authorization).toBe("Bearer server-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const payload = JSON.parse(init.body as string);
    expect(payload).toMatchObject({
      model: "anthropic/claude-sonnet-5-5",
      max_tokens: 2048,
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
    });
  });

  test("forwards a multimodal message (text + inline image) unchanged", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "anthropic/claude-opus-4-6",
      fetchImpl,
    });

    await client.messages({
      system: "critique this render",
      maxTokens: 512,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "does this match 'scorpio symbol'?" },
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/png",
                data: "aGVsbG8=",
              },
            },
          ],
        },
      ],
    });

    const payload = JSON.parse(calls[0]!.init!.body as string);
    expect(payload.messages[0].content).toEqual([
      { type: "text", text: "does this match 'scorpio symbol'?" },
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data: "aGVsbG8=" },
      },
    ]);
  });

  test("concatenates only text blocks and returns token usage", async () => {
    const { fetchImpl } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    expect(result.text).toBe("hello world");
    expect(result.usage.inputTokens).toBe(100);
    expect(result.usage.outputTokens).toBe(50);
  });

  test("passes output_config through for structured output", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });
    const format = {
      type: "json_schema",
      schema: {
        type: "object",
        properties: { reply: { type: "string" } },
        required: ["reply"],
        additionalProperties: false,
      },
    };

    await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
      outputConfig: { format },
    });

    const payload = JSON.parse(calls[0]!.init!.body as string);
    expect(payload.output_config).toEqual({ format });
  });

  test("sends no output_config when none is given", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });

    await client.messages({ system: "", messages: [], maxTokens: 10 });

    expect(JSON.parse(calls[0]!.init!.body as string)).not.toHaveProperty(
      "output_config",
    );
  });

  test("reports the served model, stop reason, and charge id", async () => {
    const { fetchImpl } = makeFetch({
      body: {
        ...OK_BODY,
        model: "claude-haiku-5-5",
        stop_reason: "max_tokens",
      },
      headers: { [SYNAPSE_CHARGE_HEADER]: "charge-123" },
    });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "anthropic/claude-sonnet-5-5",
      fetchImpl,
    });

    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });

    expect(result.model).toBe("claude-haiku-5-5");
    expect(result.stopReason).toBe("max_tokens");
    expect(result.chargeId).toBe("charge-123");
    expect(result.chargeIds).toEqual(["charge-123"]);
  });

  test("reports every charge a call settled, in order", async () => {
    const { fetchImpl } = makeFetch({
      body: OK_BODY,
      headers: { [SYNAPSE_CHARGE_HEADER]: "charge-1, charge-2" },
    });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });

    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });

    expect(result.chargeIds).toEqual(["charge-1", "charge-2"]);
    expect(result.chargeId).toBe("charge-1");
  });

  test("reports nulls when the gateway omits the model, stop reason, or charge", async () => {
    const { fetchImpl } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });

    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });

    expect(result.model).toBeNull();
    expect(result.stopReason).toBeNull();
    expect(result.chargeId).toBeNull();
    expect(result.chargeIds).toEqual([]);
  });

  test("a per-request key (BYOK) overrides the configured key", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "server-key",
      model: "m",
      fetchImpl,
    });
    await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
      apiKey: "byok-key",
    });
    const headers = calls[0]!.init!.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("byok-key");
    expect(headers.authorization).toBe("Bearer byok-key");
  });

  test("forwards the end user's token only when given", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "server-key",
      model: "m",
      fetchImpl,
    });

    await client.messages({ system: "", messages: [], maxTokens: 10 });
    await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
      userToken: "user-access-token",
    });

    const without = calls[0]!.init!.headers as Record<string, string>;
    const withToken = calls[1]!.init!.headers as Record<string, string>;
    expect("x-omni-user-token" in without).toBe(false);
    expect(withToken["x-omni-user-token"]).toBe("user-access-token");
    // the key still authenticates the call
    expect(withToken.authorization).toBe("Bearer server-key");
  });

  test("estimates cost from the rate when Synapse reports none", async () => {
    const { fetchImpl } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      rate: { inputCentsPerMTok: 300, outputCentsPerMTok: 1500 },
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    // 100/1e6*300 + 50/1e6*1500 = 0.03 + 0.075 = 0.105
    expect(result.usage.costCents).toBeCloseTo(0.105, 6);
  });

  test("uses the gateway's reported provider cost over the estimate", async () => {
    const { fetchImpl } = makeFetch({
      body: OK_BODY,
      headers: {
        "x-synapse-provider-cost-usd": "0.0712",
        "x-synapse-cost-usd": "0.1424",
        "x-synapse-credits": "14.24",
      },
    });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      rate: { inputCentsPerMTok: 300, outputCentsPerMTok: 1500 },
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    // Real spend in cents is the pre-margin provider cost, never the retail charge
    expect(result.usage.costCents).toBeCloseTo(7.12, 6);
    expect(result.usage.chargedUsd).toBeCloseTo(0.1424, 6);
    expect(result.usage.credits).toBeCloseTo(14.24, 6);
  });

  test("a zero reported cost (BYOK) is a real zero, not unknown", async () => {
    const { fetchImpl } = makeFetch({
      body: OK_BODY,
      headers: {
        "x-synapse-provider-cost-usd": "0",
        "x-synapse-cost-usd": "0",
        "x-synapse-credits": "0",
      },
    });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      rate: { inputCentsPerMTok: 300, outputCentsPerMTok: 1500 },
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    expect(result.usage.costCents).toBe(0);
    expect(result.usage.chargedUsd).toBe(0);
  });

  test("ignores a malformed cost header and falls back to the estimate", async () => {
    const { fetchImpl } = makeFetch({
      body: OK_BODY,
      headers: { "x-synapse-provider-cost-usd": "not-a-number" },
    });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      rate: { inputCentsPerMTok: 300, outputCentsPerMTok: 1500 },
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    expect(result.usage.costCents).toBeCloseTo(0.105, 6);
    expect(result.usage.chargedUsd).toBeNull();
    expect(result.usage.credits).toBeNull();
  });

  test("cost is null when no rate is configured and none is reported", async () => {
    const { fetchImpl } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });
    const result = await client.messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });
    expect(result.usage.costCents).toBeNull();
  });

  test("throws a generic error on a non-2xx response (no provider detail)", async () => {
    const { fetchImpl } = makeFetch({ ok: false, status: 502 });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });
    await expect(
      client.messages({ system: "", messages: [], maxTokens: 10 }),
    ).rejects.toThrow("synapse request failed");
  });

  test("throws a generic error on a transport failure", async () => {
    const { fetchImpl } = makeFetch({ throws: true });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });
    await expect(
      client.messages({ system: "", messages: [], maxTokens: 10 }),
    ).rejects.toThrow("synapse request failed");
  });

  test("throws when no key is available (misuse guard)", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const client = createSynapseClient({
      baseUrl: "https://g",
      model: "m",
      fetchImpl,
    });
    await expect(
      client.messages({ system: "", messages: [], maxTokens: 10 }),
    ).rejects.toThrow("no api key available");
    expect(calls).toHaveLength(0);
  });
});

describe("createSynapseClient.messages tool use", () => {
  const LIST_SERVICES = {
    name: "list_services",
    description: "List the services in a project",
    input_schema: {
      type: "object",
      properties: { project: { type: "string" } },
      required: ["project"],
    },
  };

  const TOOL_USE_CONTENT: SynapseResponseBlock[] = [
    { type: "text", text: "Checking the project." },
    {
      type: "tool_use",
      id: "toolu_1",
      name: "list_services",
      input: { project: "storefront" },
    },
    {
      type: "tool_use",
      id: "toolu_2",
      name: "get_logs",
      input: { service: "web", lines: 50 },
    },
  ];

  const TOOL_USE_BODY = {
    model: "claude-sonnet-5-5",
    stop_reason: "tool_use",
    content: TOOL_USE_CONTENT,
    usage: { input_tokens: 900, output_tokens: 80 },
  };

  const client = (fetchImpl: typeof fetch) =>
    createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "anthropic/claude-sonnet-5-5",
      fetchImpl,
    });

  test("sends tools with tool_choice auto, only the fields the gateway reads", async () => {
    const { fetchImpl, calls } = makeFetch({ body: TOOL_USE_BODY });

    await client(fetchImpl).messages({
      system: "sys",
      messages: [{ role: "user", content: "what is running?" }],
      maxTokens: 1024,
      tools: [
        LIST_SERVICES,
        // extra fields a caller may carry are not sent
        {
          name: "get_logs",
          input_schema: { type: "object" },
          strict: true,
          cache_control: { type: "ephemeral" },
        } as SynapseTool,
      ],
    });

    const payload = JSON.parse(calls[0]!.init!.body as string);
    expect(payload.tools).toEqual([
      LIST_SERVICES,
      { name: "get_logs", input_schema: { type: "object" } },
    ]);
    expect(payload.tool_choice).toEqual({ type: "auto" });
  });

  test("sends neither tools nor tool_choice without tools", async () => {
    for (const tools of [undefined, []]) {
      const { fetchImpl, calls } = makeFetch({ body: OK_BODY });

      await client(fetchImpl).messages({
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
        maxTokens: 10,
        tools,
      });

      // the text-only request body is exactly what it was before tool use
      expect(JSON.parse(calls[0]!.init!.body as string)).toEqual({
        model: "anthropic/claude-sonnet-5-5",
        max_tokens: 10,
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      });
    }
  });

  test("returns the tool use blocks in order with the tool_use stop reason", async () => {
    const { fetchImpl } = makeFetch({ body: TOOL_USE_BODY });

    const result = await client(fetchImpl).messages({
      system: "",
      messages: [{ role: "user", content: "what is running?" }],
      maxTokens: 1024,
      tools: [LIST_SERVICES],
    });

    expect(result.stopReason).toBe("tool_use");
    expect(result.text).toBe("Checking the project.");
    expect(result.content).toEqual(TOOL_USE_CONTENT);
  });

  test("leaves out blank text, unknown blocks, and malformed tool uses", async () => {
    const { fetchImpl } = makeFetch({
      body: {
        stop_reason: "tool_use",
        content: [
          { type: "text", text: "" },
          { type: "text", text: "  \n" },
          { type: "thinking", thinking: "" },
          { type: "tool_use", name: "no_id", input: {} },
          { type: "tool_use", id: "toolu_3", input: {} },
          { type: "tool_use", id: "toolu_4", name: "list_projects" },
          { type: "tool_use", id: "toolu_5", name: "bad_input", input: [1] },
        ],
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    });

    const result = await client(fetchImpl).messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });

    expect(result.content).toEqual([
      { type: "tool_use", id: "toolu_4", name: "list_projects", input: {} },
      { type: "tool_use", id: "toolu_5", name: "bad_input", input: {} },
    ]);
  });

  test("a text-only reply returns its text as a single text block", async () => {
    const { fetchImpl } = makeFetch({
      body: {
        stop_reason: "end_turn",
        content: [{ type: "text", text: "All services are healthy." }],
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    });

    const result = await client(fetchImpl).messages({
      system: "",
      messages: [],
      maxTokens: 10,
    });

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("All services are healthy.");
    expect(result.content).toEqual([
      { type: "text", text: "All services are healthy." },
    ]);
  });

  test("sends the assistant tool calls back and one turn per tool result", async () => {
    const first = makeFetch({ body: TOOL_USE_BODY });
    const step = await client(first.fetchImpl).messages({
      system: "",
      messages: [{ role: "user", content: "what is running?" }],
      maxTokens: 1024,
      tools: [LIST_SERVICES],
    });

    const results: SynapseToolResultBlock[] = [
      {
        type: "tool_result",
        tool_use_id: "toolu_1",
        content: '["web","worker"]',
      },
      {
        type: "tool_result",
        tool_use_id: "toolu_2",
        content: "error: service not found",
        is_error: true,
      },
    ];
    const messages: SynapseMessage[] = [
      { role: "user", content: "what is running?" },
      { role: "assistant", content: step.content },
      {
        role: "user",
        content: [...results, { type: "text", text: "keep it short" }],
      },
    ];

    const second = makeFetch({ body: OK_BODY });
    await client(second.fetchImpl).messages({
      system: "",
      messages,
      maxTokens: 1024,
      tools: [LIST_SERVICES],
    });

    const payload = JSON.parse(second.calls[0]!.init!.body as string);
    expect(payload.messages).toEqual([
      { role: "user", content: "what is running?" },
      { role: "assistant", content: TOOL_USE_CONTENT },
      { role: "user", content: [results[0]] },
      { role: "user", content: [results[1]] },
      { role: "user", content: [{ type: "text", text: "keep it short" }] },
    ]);
    // the caller's own transcript is left untouched
    expect(messages[2]!.content).toHaveLength(3);
  });

  test("keeps blocks before a tool result in their own turn, in order", async () => {
    const { fetchImpl, calls } = makeFetch({ body: OK_BODY });
    const result: SynapseToolResultBlock = {
      type: "tool_result",
      tool_use_id: "toolu_1",
      content: "ok",
    };

    await client(fetchImpl).messages({
      system: "",
      maxTokens: 10,
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "before" }, result],
        },
      ],
    });

    expect(JSON.parse(calls[0]!.init!.body as string).messages).toEqual([
      { role: "user", content: [{ type: "text", text: "before" }] },
      { role: "user", content: [result] },
    ]);
  });
});

describe("estimateSynapseCostCents", () => {
  test("computes cents from tokens and the per-million rate", () => {
    expect(
      estimateSynapseCostCents(1_000_000, 1_000_000, {
        inputCentsPerMTok: 300,
        outputCentsPerMTok: 1500,
      }),
    ).toBeCloseTo(1800, 6);
  });
});

describe("SynapseRequestError", () => {
  for (const status of [402, 503]) {
    test(`a ${status} response throws a SynapseRequestError carrying the status`, async () => {
      const { fetchImpl } = makeFetch({ ok: false, status });
      const client = createSynapseClient({
        baseUrl: "https://g",
        apiKey: "k",
        model: "m",
        fetchImpl,
      });

      const err = await client
        .messages({ system: "s", messages: [], maxTokens: 1 })
        .catch((e) => e);

      expect(err).toBeInstanceOf(SynapseRequestError);
      expect(err).toBeInstanceOf(Error);
      expect((err as SynapseRequestError).status).toBe(status);
      expect((err as SynapseRequestError).name).toBe("SynapseRequestError");
      // existing message is preserved for callers matching on it
      expect((err as Error).message).toBe(
        `synapse request failed: status ${status}`,
      );
    });
  }

  test("a transport failure throws a SynapseRequestError with no status", async () => {
    const { fetchImpl } = makeFetch({ throws: true });
    const client = createSynapseClient({
      baseUrl: "https://g",
      apiKey: "k",
      model: "m",
      fetchImpl,
    });

    const err = await client
      .messages({ system: "s", messages: [], maxTokens: 1 })
      .catch((e) => e);

    expect(err).toBeInstanceOf(SynapseRequestError);
    expect((err as SynapseRequestError).status).toBeUndefined();
    expect((err as Error).message).toBe("synapse request failed: network down");
  });
});
