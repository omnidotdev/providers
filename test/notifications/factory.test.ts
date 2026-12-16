import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";

import { createNotificationProvider } from "../../src/notifications";
import { HeraldNotificationProvider } from "../../src/notifications/herald";
import { NoopNotificationProvider } from "../../src/notifications/noop";

import type { Mock } from "bun:test";

let warn: Mock<typeof console.warn>;

beforeEach(() => {
  warn = spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

describe("createNotificationProvider", () => {
  it("should create noop provider by default", () => {
    const provider = createNotificationProvider({});

    expect(provider).toBeInstanceOf(NoopNotificationProvider);
  });

  it("should create noop provider explicitly", () => {
    const provider = createNotificationProvider({ provider: "noop" });

    expect(provider).toBeInstanceOf(NoopNotificationProvider);
  });

  it("should create herald provider with valid config", () => {
    const provider = createNotificationProvider({
      provider: "herald",
      apiKey: "hk_test_123",
      apiUrl: "https://herald.example.com",
      defaultFrom: "noreply@example.com",
    });

    expect(provider).toBeInstanceOf(HeraldNotificationProvider);
  });

  it("should fall back to noop and warn when apiUrl is missing", () => {
    const provider = createNotificationProvider({
      provider: "herald",
      apiKey: "hk_secret_123",
      defaultFrom: "noreply@example.com",
    });

    expect(provider).toBeInstanceOf(NoopNotificationProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("not set");
    expect(message).toContain("disabled");
    expect(message).not.toContain("hk_secret_123");
  });

  it("should fall back to noop and warn when apiKey is missing", () => {
    const provider = createNotificationProvider({
      provider: "herald",
      apiUrl: "https://herald.example.com",
      defaultFrom: "noreply@example.com",
    });

    expect(provider).toBeInstanceOf(NoopNotificationProvider);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("herald.example.com");
  });

  it("should fall back to noop and warn when defaultFrom is missing", () => {
    const provider = createNotificationProvider({
      provider: "herald",
      apiKey: "hk_test_123",
      apiUrl: "https://herald.example.com",
    });

    expect(provider).toBeInstanceOf(NoopNotificationProvider);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("should not warn for a fully configured herald provider", () => {
    createNotificationProvider({
      provider: "herald",
      apiKey: "hk_test_123",
      apiUrl: "https://herald.example.com",
      defaultFrom: "noreply@example.com",
    });

    expect(warn).not.toHaveBeenCalled();
  });
});
