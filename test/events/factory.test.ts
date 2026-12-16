import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";

import { createEventsProvider } from "../../src/events";
import { HttpEventsProvider } from "../../src/events/http";
import { NoopEventsProvider } from "../../src/events/noop";

import type { Mock } from "bun:test";

let warn: Mock<typeof console.warn>;

beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

describe("createEventsProvider", () => {
  it("should create noop provider by default without warning", () => {
    expect(createEventsProvider({})).toBeInstanceOf(NoopEventsProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should create an HTTP provider with full config", () => {
    const provider = createEventsProvider({
      provider: "http",
      baseUrl: "https://vortex.test",
      apiKey: "key",
    });

    expect(provider).toBeInstanceOf(HttpEventsProvider);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should fall back to noop and warn when baseUrl is missing", () => {
    const provider = createEventsProvider({
      provider: "http",
      apiKey: "secret-api-key",
    });

    expect(provider).toBeInstanceOf(NoopEventsProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("not set");
    expect(message).toContain("disabled");
    expect(message).not.toContain("secret-api-key");
  });

  it("should fall back to noop and warn when apiKey is missing", () => {
    const provider = createEventsProvider({
      provider: "http",
      baseUrl: "https://vortex.test",
    });

    expect(provider).toBeInstanceOf(NoopEventsProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("vortex.test");
  });
});
