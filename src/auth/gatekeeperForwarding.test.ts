import { afterEach, describe, expect, mock, test } from "bun:test";

import {
  GATEKEEPER_CLIENT_IP_HEADER,
  GATEKEEPER_FORWARDER_HEADER,
  gatekeeperForwardingHeaders,
} from "./gatekeeperForwarding";
import { GatekeeperOrgClient } from "./gatekeeperOrg";

const forwarder = (clientIp: () => string | null | undefined) => ({
  clientId: "app",
  clientSecret: "app-secret",
  clientIp,
});

describe("gatekeeperForwardingHeaders", () => {
  test("carries the client IP with the app's credentials", () => {
    expect(
      gatekeeperForwardingHeaders(forwarder(() => " 203.0.113.7 ")),
    ).toEqual({
      [GATEKEEPER_CLIENT_IP_HEADER]: "203.0.113.7",
      [GATEKEEPER_FORWARDER_HEADER]: `Basic ${btoa("app:app-secret")}`,
    });
  });

  test("sends nothing without a forwarder, an IP or credentials", () => {
    expect(gatekeeperForwardingHeaders(undefined)).toEqual({});
    expect(gatekeeperForwardingHeaders(forwarder(() => undefined))).toEqual({});
    expect(
      gatekeeperForwardingHeaders(
        forwarder(() => {
          throw new Error("no request");
        }),
      ),
    ).toEqual({});
    expect(
      gatekeeperForwardingHeaders({
        clientId: "app",
        clientSecret: "",
        clientIp: () => "203.0.113.7",
      }),
    ).toEqual({});
  });
});

describe("GatekeeperOrgClient forwarding", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("user calls carry the forwarded IP", async () => {
    const fetchMock = mock(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify([]), { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = new GatekeeperOrgClient("https://id.test", {
      forwarder: forwarder(() => "203.0.113.7"),
    });
    await client.listInvitations("org-1", "token").catch(() => undefined);

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get(GATEKEEPER_CLIENT_IP_HEADER)).toBe("203.0.113.7");
    expect(headers.get("authorization")).toBe("Bearer token");
  });
});
