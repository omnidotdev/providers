import { describe, expect, test } from "bun:test";

import { SafeFetchError } from "./errors";
import { safeFetch } from "./safeFetch";

import type { SafeFetchErrorCode } from "./errors";
import type { Resolver } from "./host";
import type { SafeFetchOptions } from "./safeFetch";
import type { Transport, TransportRequest } from "./transport";

const PUBLIC = "93.184.216.34";
const PUBLIC_V6 = "2606:4700:4700::1111";

/** DNS stand-in: each host answers with the given addresses */
const dns =
  (table: Record<string, string[]>): Resolver =>
  async (hostname) => {
    const answers = table[hostname];
    if (!answers) throw new Error("ENOTFOUND");
    return answers;
  };

/** A resolver that must never be consulted */
const noDns: Resolver = async () => {
  throw new Error("resolver consulted");
};

const encoder = new TextEncoder();

async function* chunks(...parts: (string | Uint8Array)[]) {
  for (const part of parts)
    yield typeof part === "string" ? encoder.encode(part) : part;
}

type Reply = {
  status?: number;
  headers?: Record<string, string>;
  body?: AsyncIterable<Uint8Array>;
};

/** Transport stand-in answering by URL, recording every request it makes */
const server = (routes: Record<string, Reply>) => {
  const requests: Omit<TransportRequest, "signal">[] = [];
  let closed = 0;
  const transport: Transport = async ({ signal: _, ...request }) => {
    requests.push(request);
    const reply = routes[request.url.toString()];
    if (!reply) throw new Error("ECONNREFUSED 10.0.0.7:443");
    return {
      status: reply.status ?? 200,
      headers: new Headers(
        reply.headers ?? { "content-type": "text/html; charset=utf-8" },
      ),
      body: reply.body ?? chunks("<p>hi</p>"),
      close: () => {
        closed++;
      },
    };
  };
  return { transport, requests, closed: () => closed };
};

const failure = async (
  promise: Promise<unknown>,
): Promise<SafeFetchErrorCode> => {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SafeFetchError) return err.code;
    throw err;
  }
  throw new Error("expected the fetch to fail");
};

const PAGE = "https://links.example.com/juno";

/** A link page importer's policy: HTML only, three redirects */
const LINK_PAGE: SafeFetchOptions = {
  maxRedirects: 3,
  requireOk: true,
  contentTypes: ["text/html", "application/xhtml+xml"],
  timeoutMs: 8_000,
  maxBytes: 2 * 1024 * 1024,
};

describe("safeFetch (link page policy)", () => {
  test("reads an HTML page, connecting only to the checked addresses", async () => {
    const { transport, requests } = server({
      [PAGE]: { body: chunks("<a href=", '"https://juno.fm">Site</a>') },
    });

    const page = await safeFetch(PAGE, {
      ...LINK_PAGE,
      resolve: dns({ "links.example.com": [PUBLIC] }),
      transport,
    });

    expect(page.text()).toBe('<a href="https://juno.fm">Site</a>');
    expect(page.url.toString()).toBe(PAGE);
    expect(page.status).toBe(200);
    expect(page.contentType).toBe("text/html");
    expect(requests[0]?.addresses).toEqual([PUBLIC]);
  });

  test("only fetches https on the default port, without credentials", async () => {
    const options = {
      ...LINK_PAGE,
      resolve: dns({ "links.example.com": [PUBLIC] }),
      transport: server({}).transport,
    };

    for (const [url, code] of [
      ["http://links.example.com/juno", "scheme_not_allowed"],
      ["ftp://links.example.com/juno", "scheme_not_allowed"],
      ["https://links.example.com:8443/juno", "port_not_allowed"],
      ["https://user:pass@links.example.com/juno", "credentials_in_url"],
    ] as const)
      expect(await failure(safeFetch(url, options))).toBe(code);
  });

  test("refuses IP literals and private hostnames before any lookup", async () => {
    let lookups = 0;
    const resolve: Resolver = async () => {
      lookups++;
      return [PUBLIC];
    };

    for (const url of [
      "https://127.0.0.1/",
      "https://[::1]/",
      "https://169.254.169.254/latest/meta-data",
      "https://2130706433/",
      "https://localhost/",
      "https://kubernetes.default.svc/",
      "https://metadata/",
    ])
      expect(
        await failure(
          safeFetch(url, {
            ...LINK_PAGE,
            resolve,
            transport: server({}).transport,
          }),
        ),
      ).toBe("blocked_host");
    expect(lookups).toBe(0);
  });

  test("refuses a name that resolves to any private address", async () => {
    const { transport, requests } = server({ [PAGE]: {} });

    for (const answers of [
      ["127.0.0.1"],
      ["10.0.0.5"],
      ["169.254.169.254"],
      ["100.64.0.1"],
      ["168.63.129.16"],
      ["::1"],
      ["fd00::1"],
      ["::ffff:192.168.0.1"],
      ["::ffff:a9fe:a9fe"],
      ["64:ff9b::a9fe:a9fe"],
      ["fe80::1%eth0"],
      ["not-an-address"],
      [PUBLIC, "10.0.0.5"],
      [PUBLIC_V6, "fd00::1"],
    ])
      expect(
        await failure(
          safeFetch(PAGE, {
            ...LINK_PAGE,
            resolve: dns({ "links.example.com": answers }),
            transport,
          }),
        ),
      ).toBe("blocked_address");
    expect(requests).toHaveLength(0);
  });

  test("resolves the name made absolute, never through search domains", async () => {
    const asked: string[] = [];
    const { transport } = server({ [PAGE]: {} });

    await safeFetch(PAGE, {
      ...LINK_PAGE,
      resolve: async (host) => {
        asked.push(host);
        return [PUBLIC];
      },
      transport,
    });

    // the injected resolver sees the bare name; the default one adds the root dot
    expect(asked).toEqual(["links.example.com"]);
  });

  test("fails cleanly when the name does not resolve", async () => {
    for (const resolve of [dns({}), dns({ "links.example.com": [] })])
      expect(
        await failure(
          safeFetch(PAGE, {
            ...LINK_PAGE,
            resolve,
            transport: server({}).transport,
          }),
        ),
      ).toBe("dns_failed");
  });

  test("follows redirects, checking every hop", async () => {
    const { transport, requests } = server({
      [PAGE]: { status: 301, headers: { location: "/juno/" } },
      "https://links.example.com/juno/": {
        status: 302,
        headers: { location: "https://www.juno.example/links" },
      },
      "https://www.juno.example/links": {},
    });

    const page = await safeFetch(PAGE, {
      ...LINK_PAGE,
      resolve: dns({
        "links.example.com": [PUBLIC],
        "www.juno.example": [PUBLIC_V6],
      }),
      transport,
    });

    expect(page.url.toString()).toBe("https://www.juno.example/links");
    expect(requests.map((r) => r.url.toString())).toEqual([
      PAGE,
      "https://links.example.com/juno/",
      "https://www.juno.example/links",
    ]);
    expect(requests[2]?.addresses).toEqual([PUBLIC_V6]);
  });

  test("refuses a redirect to a private address, an IP, or plain http", async () => {
    const resolve = dns({
      "links.example.com": [PUBLIC],
      "internal.example.com": ["10.1.2.3"],
    });

    for (const [location, code] of [
      ["https://internal.example.com/", "blocked_address"],
      ["https://169.254.169.254/latest/meta-data", "blocked_host"],
      ["https://[::ffff:127.0.0.1]/", "blocked_host"],
      ["https://kubernetes.default.svc/", "blocked_host"],
      ["http://links.example.com/juno", "scheme_not_allowed"],
      ["https://links.example.com:6443/", "port_not_allowed"],
    ] as const) {
      const { transport, requests } = server({
        [PAGE]: { status: 307, headers: { location } },
      });
      expect(
        await failure(safeFetch(PAGE, { ...LINK_PAGE, resolve, transport })),
      ).toBe(code);
      expect(requests).toHaveLength(1);
    }
  });

  test("refuses a private host at the second redirect", async () => {
    const { transport, requests } = server({
      [PAGE]: { status: 302, headers: { location: "/juno/" } },
      "https://links.example.com/juno/": {
        status: 302,
        headers: { location: "https://cdn.example.net/juno" },
      },
      "https://cdn.example.net/juno": {},
    });

    expect(
      await failure(
        safeFetch(PAGE, {
          ...LINK_PAGE,
          resolve: dns({
            "links.example.com": [PUBLIC],
            "cdn.example.net": ["169.254.169.254"],
          }),
          transport,
        }),
      ),
    ).toBe("blocked_address");
    expect(requests).toHaveLength(2);
  });

  test("stops after three redirects", async () => {
    const hop = (n: number) => `https://links.example.com/hop-${n}`;
    const routes: Record<string, Reply> = {
      [PAGE]: { status: 302, headers: { location: hop(1) } },
    };
    for (let n = 1; n <= 4; n++)
      routes[hop(n)] = { status: 302, headers: { location: hop(n + 1) } };
    const { transport, requests } = server(routes);

    expect(
      await failure(
        safeFetch(PAGE, {
          ...LINK_PAGE,
          resolve: dns({ "links.example.com": [PUBLIC] }),
          transport,
        }),
      ),
    ).toBe("too_many_redirects");
    expect(requests).toHaveLength(4);
  });

  test("refuses a redirect it cannot follow", async () => {
    for (const reply of [
      { status: 302 },
      { status: 300, headers: { location: "/elsewhere" } },
    ]) {
      const { transport } = server({ [PAGE]: reply });
      expect(
        await failure(
          safeFetch(PAGE, {
            ...LINK_PAGE,
            resolve: dns({ "links.example.com": [PUBLIC] }),
            transport,
          }),
        ),
      ).toBe("bad_status");
    }
  });

  test("only reads HTML", async () => {
    for (const contentType of [
      "application/json",
      "image/png",
      "text/plain",
      "",
    ]) {
      const { transport } = server({
        [PAGE]: { headers: { "content-type": contentType } },
      });
      expect(
        await failure(
          safeFetch(PAGE, {
            ...LINK_PAGE,
            resolve: dns({ "links.example.com": [PUBLIC] }),
            transport,
          }),
        ),
      ).toBe("content_type");
    }
  });

  test("refuses error statuses", async () => {
    const { transport } = server({ [PAGE]: { status: 404 } });
    const error = await safeFetch(PAGE, {
      ...LINK_PAGE,
      resolve: dns({ "links.example.com": [PUBLIC] }),
      transport,
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(SafeFetchError);
    expect((error as SafeFetchError).code).toBe("bad_status");
    expect((error as SafeFetchError).status).toBe(404);
  });

  test("caps the body size, declared or streamed", async () => {
    const limits = { ...LINK_PAGE, maxBytes: 10, timeoutMs: 1000 };
    const resolve = dns({ "links.example.com": [PUBLIC] });

    const declared = server({
      [PAGE]: {
        headers: { "content-type": "text/html", "content-length": "11" },
      },
    });
    expect(
      await failure(
        safeFetch(PAGE, { ...limits, resolve, transport: declared.transport }),
      ),
    ).toBe("too_large");

    const streamed = server({
      [PAGE]: { body: chunks("<p>12345", "67890</p>") },
    });
    expect(
      await failure(
        safeFetch(PAGE, { ...limits, resolve, transport: streamed.transport }),
      ),
    ).toBe("too_large");
    expect(streamed.closed()).toBe(1);
  });

  test("gives up when the page takes too long", async () => {
    const limits = { ...LINK_PAGE, maxBytes: 1000, timeoutMs: 50 };
    const resolve = dns({ "links.example.com": [PUBLIC] });

    // a server that never answers
    const silent: Transport = () => new Promise(() => {});
    expect(
      await failure(safeFetch(PAGE, { ...limits, resolve, transport: silent })),
    ).toBe("timeout");

    // a server that answers, then trickles the body forever
    async function* forever() {
      yield encoder.encode("<p>");
      await new Promise(() => {});
    }
    const trickle = server({ [PAGE]: { body: forever() } });
    expect(
      await failure(
        safeFetch(PAGE, { ...limits, resolve, transport: trickle.transport }),
      ),
    ).toBe("timeout");

    // a resolver that never answers
    expect(
      await failure(
        safeFetch(PAGE, {
          ...limits,
          resolve: () => new Promise(() => {}),
          transport: server({}).transport,
        }),
      ),
    ).toBe("timeout");
  });

  test("one deadline covers every hop", async () => {
    const slowHop: Transport = async ({ url }) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        status: 302,
        headers: new Headers({ location: `${url.pathname}x` }),
        body: chunks(),
        close: () => {},
      };
    };

    // each hop is quick, together they pass the deadline
    expect(
      await failure(
        safeFetch(PAGE, {
          ...LINK_PAGE,
          maxRedirects: 10,
          timeoutMs: 100,
          resolve: dns({ "links.example.com": [PUBLIC] }),
          transport: slowHop,
        }),
      ),
    ).toBe("timeout");
  });

  test("reports a dropped connection as a network failure", async () => {
    expect(
      await failure(
        safeFetch(PAGE, {
          ...LINK_PAGE,
          resolve: dns({ "links.example.com": [PUBLIC] }),
          transport: server({}).transport,
        }),
      ),
    ).toBe("network");
  });

  test("decodes the charset the server names", async () => {
    const { transport } = server({
      [PAGE]: {
        headers: { "content-type": "text/html; charset=windows-1252" },
        body: chunks(new Uint8Array([0x43, 0x61, 0x66, 0xe9])),
      },
    });
    const page = await safeFetch(PAGE, {
      ...LINK_PAGE,
      resolve: dns({ "links.example.com": [PUBLIC] }),
      transport,
    });
    expect(page.text()).toBe("Café");
  });
});

describe("safeFetch (HTTP connector policy)", () => {
  const STATS = "https://stats.example.com/api/stats";
  const CONNECTOR: SafeFetchOptions = {
    allowQuery: false,
    allowIpLiterals: true,
  };
  const json = (value: unknown): Reply => ({
    headers: { "content-type": "application/json" },
    body: chunks(JSON.stringify(value)),
  });

  test("connects to the checked address with the original host name", async () => {
    const { transport, requests } = server({ [STATS]: json({ ok: true }) });

    const response = await safeFetch(STATS, {
      ...CONNECTOR,
      headers: { Authorization: "Bearer k", Host: "evil.example" },
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      transport,
    });

    expect(response.status).toBe(200);
    expect(response.text()).toBe('{"ok":true}');
    const [request] = requests;
    expect(request?.url.host).toBe("stats.example.com");
    expect(request?.url.pathname).toBe("/api/stats");
    expect(request?.addresses).toEqual([PUBLIC]);
    expect(request?.method).toBe("GET");
    expect(request?.headers.authorization).toBe("Bearer k");
    // the transport sets the host from the URL; a caller cannot override it
    expect(request?.headers.host).toBeUndefined();
  });

  test("a public IP literal is called at that address, without DNS", async () => {
    const url = `https://${PUBLIC}/api/stats`;
    const { transport, requests } = server({ [url]: json({}) });

    await safeFetch(url, { ...CONNECTOR, resolve: noDns, transport });
    expect(requests[0]?.addresses).toEqual([PUBLIC]);
  });

  test("refuses a host that resolves to any private address", async () => {
    // a public answer alongside a private one is still refused
    expect(
      await failure(
        safeFetch("https://rebind.example.com/", {
          ...CONNECTOR,
          resolve: dns({ "rebind.example.com": [PUBLIC, "10.0.0.7"] }),
          transport: server({}).transport,
        }),
      ),
    ).toBe("blocked_address");
  });

  test("refuses a host that does not resolve", async () => {
    expect(
      await failure(
        safeFetch("https://nowhere.example.com/", {
          ...CONNECTOR,
          resolve: dns({}),
          transport: server({}).transport,
        }),
      ),
    ).toBe("dns_failed");
  });

  test("does not follow redirects", async () => {
    const { transport, requests } = server({
      "https://stats.example.com/moved": {
        status: 302,
        headers: { location: "https://169.254.169.254/latest/meta-data" },
      },
    });

    const error = await safeFetch("https://stats.example.com/moved", {
      ...CONNECTOR,
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      transport,
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("redirect");
    expect((error as SafeFetchError).message).toBe(
      "The address redirected; use its final URL",
    );
    expect(requests).toHaveLength(1);
  });

  test("returns a non-2xx status for the caller to judge", async () => {
    const { transport } = server({
      [STATS]: { status: 401, body: chunks("no") },
    });

    const response = await safeFetch(STATS, {
      ...CONNECTOR,
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      transport,
    });
    expect(response.status).toBe(401);
  });

  test("stops reading past the size cap", async () => {
    const { transport } = server({
      "https://stats.example.com/big": { body: chunks("x".repeat(2048)) },
    });

    const error = await safeFetch("https://stats.example.com/big", {
      ...CONNECTOR,
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      maxBytes: 1024,
      transport,
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("too_large");
    expect((error as SafeFetchError).message).toBe(
      "The response is larger than 1 KB",
    );
  });

  test("gives up after the timeout", async () => {
    const slow: Transport = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return {
        status: 200,
        headers: new Headers(),
        body: chunks("{}"),
        close: () => {},
      };
    };

    const error = await safeFetch("https://stats.example.com/slow", {
      ...CONNECTOR,
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      timeoutMs: 50,
      transport: slow,
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("timeout");
    expect((error as SafeFetchError).message).toBe(
      "The address did not answer within 0.05 seconds",
    );
  });

  test("errors carry only user-safe messages", async () => {
    const error = await safeFetch("https://stats.example.com/down", {
      ...CONNECTOR,
      resolve: dns({ "stats.example.com": [PUBLIC] }),
      transport: server({}).transport,
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(SafeFetchError);
    expect((error as SafeFetchError).code).toBe("network");
    expect((error as Error).message).toBe("The address could not be reached");
    // the detail stays on the cause, for server logs only
    expect(((error as Error).cause as Error).message).toContain("10.0.0.7");
  });
});

describe("safeFetch with operator-trusted hosts", () => {
  const TRUSTED: SafeFetchOptions = {
    allowQuery: false,
    allowIpLiterals: true,
    trustedHosts: ["stats"],
  };

  test("calls a trusted host as entered, through the system resolver", async () => {
    const { transport, requests } = server({
      "http://stats:8080/api/stats": { body: chunks('{"ok":true}') },
    });

    const response = await safeFetch("http://stats:8080/api/stats", {
      ...TRUSTED,
      headers: { Authorization: "Bearer k" },
      resolve: noDns,
      transport,
    });

    expect(response.text()).toBe('{"ok":true}');
    expect(requests[0]?.addresses).toBeNull();
    expect(requests[0]?.headers.authorization).toBe("Bearer k");
  });

  test("does not follow a trusted host's redirects by default", async () => {
    const { transport } = server({
      "http://stats:8080/moved": {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      },
    });

    expect(
      await failure(
        safeFetch("http://stats:8080/moved", {
          ...TRUSTED,
          resolve: noDns,
          transport,
        }),
      ),
    ).toBe("redirect");
  });

  test("a trusted host cannot redirect anywhere private", async () => {
    for (const [location, code] of [
      ["http://169.254.169.254/latest/meta-data", "scheme_not_allowed"],
      ["https://169.254.169.254/latest/meta-data", "blocked_address"],
      ["https://metrics/", "blocked_host"],
      ["https://cache.example.com/", "blocked_address"],
    ] as const) {
      const { transport, requests } = server({
        "http://stats:8080/moved": { status: 302, headers: { location } },
      });

      expect(
        await failure(
          safeFetch("http://stats:8080/moved", {
            ...TRUSTED,
            maxRedirects: 3,
            resolve: dns({ "cache.example.com": ["10.0.0.9"] }),
            transport,
          }),
        ),
      ).toBe(code);
      expect(requests).toHaveLength(1);
    }
  });

  test("a trusted host may redirect within the trusted hosts", async () => {
    const { transport, requests } = server({
      "http://stats:8080/a": { status: 301, headers: { location: "/a/" } },
      "http://stats:8080/a/": {},
    });

    const response = await safeFetch("http://stats:8080/a", {
      ...TRUSTED,
      maxRedirects: 1,
      resolve: noDns,
      transport,
    });
    expect(response.url.toString()).toBe("http://stats:8080/a/");
    expect(requests.map((r) => r.addresses)).toEqual([null, null]);
  });

  test("a public URL cannot redirect into a trusted host", async () => {
    const { transport, requests } = server({
      "https://stats.example.com/moved": {
        status: 302,
        headers: { location: "https://stats/api/stats" },
      },
    });

    expect(
      await failure(
        safeFetch("https://stats.example.com/moved", {
          ...TRUSTED,
          maxRedirects: 3,
          resolve: dns({ "stats.example.com": [PUBLIC] }),
          transport,
        }),
      ),
    ).toBe("blocked_host");
    expect(requests).toHaveLength(1);
  });

  test("the size cap and deadline still apply", async () => {
    const big = server({
      "http://stats:8080/big": { body: chunks("x".repeat(64)) },
    });
    expect(
      await failure(
        safeFetch("http://stats:8080/big", {
          ...TRUSTED,
          maxBytes: 16,
          transport: big.transport,
        }),
      ),
    ).toBe("too_large");

    expect(
      await failure(
        safeFetch("http://stats:8080/slow", {
          ...TRUSTED,
          timeoutMs: 30,
          transport: () => new Promise(() => {}),
        }),
      ),
    ).toBe("timeout");
  });

  test("the credential and query rules still apply", async () => {
    const { transport, requests } = server({});

    for (const [url, code] of [
      ["http://stats:8080/api/stats?key=secret", "query_not_allowed"],
      ["http://user:pass@stats:8080/", "credentials_in_url"],
    ] as const)
      expect(await failure(safeFetch(url, { ...TRUSTED, transport }))).toBe(
        code,
      );
    expect(requests).toHaveLength(0);
  });
});

describe("safeFetch DNS rebinding", () => {
  test("a second, private answer for the same name is refused", async () => {
    // public on the first lookup, private on every one after it
    let lookups = 0;
    const rebinding: Resolver = async () =>
      lookups++ === 0 ? [PUBLIC] : ["127.0.0.1"];

    const { transport, requests } = server({
      [PAGE]: { status: 302, headers: { location: "/again" } },
      "https://links.example.com/again": {},
    });

    expect(
      await failure(
        safeFetch(PAGE, {
          maxRedirects: 3,
          resolve: rebinding,
          transport,
        }),
      ),
    ).toBe("blocked_address");
    // the one request made went to the address that was checked
    expect(requests).toHaveLength(1);
    expect(requests[0]?.addresses).toEqual([PUBLIC]);
  });

  test("each hop is resolved once and pinned to its own answer", async () => {
    let lookups = 0;
    const counting: Resolver = async () => {
      lookups++;
      return [PUBLIC];
    };
    const { transport, requests } = server({
      [PAGE]: { status: 302, headers: { location: "/next" } },
      "https://links.example.com/next": {},
    });

    await safeFetch(PAGE, { maxRedirects: 1, resolve: counting, transport });
    expect(lookups).toBe(2);
    expect(requests.map((r) => r.addresses)).toEqual([[PUBLIC], [PUBLIC]]);
  });
});

describe("safeFetch request shaping", () => {
  const resolve = dns({
    "links.example.com": [PUBLIC],
    "other.example.org": [PUBLIC],
  });

  test("drops credentials on a redirect to another origin", async () => {
    const { transport, requests } = server({
      [PAGE]: { status: 307, headers: { location: "/same" } },
      "https://links.example.com/same": {
        status: 307,
        headers: { location: "https://other.example.org/" },
      },
      "https://other.example.org/": {},
    });

    await safeFetch(PAGE, {
      maxRedirects: 2,
      headers: { Authorization: "Bearer k", Cookie: "s=1", "X-Trace": "t" },
      resolve,
      transport,
    });

    expect(requests[1]?.headers.authorization).toBe("Bearer k");
    expect(requests[2]?.headers.authorization).toBeUndefined();
    expect(requests[2]?.headers.cookie).toBeUndefined();
    expect(requests[2]?.headers["x-trace"]).toBe("t");
  });

  test("a 303 turns a POST into a GET without a body; a 307 keeps both", async () => {
    const { transport, requests } = server({
      [PAGE]: { status: 307, headers: { location: "/kept" } },
      "https://links.example.com/kept": {
        status: 303,
        headers: { location: "/done" },
      },
      "https://links.example.com/done": {},
    });

    await safeFetch(PAGE, {
      method: "post",
      body: "a=1",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      maxRedirects: 2,
      resolve,
      transport,
    });

    expect(requests.map((r) => r.method)).toEqual(["POST", "POST", "GET"]);
    expect(new TextDecoder().decode(requests[1]?.body)).toBe("a=1");
    expect(requests[1]?.headers["content-length"]).toBe("3");
    expect(requests[2]?.body).toBeUndefined();
    expect(requests[2]?.headers["content-type"]).toBeUndefined();
    expect(requests[2]?.headers["content-length"]).toBeUndefined();
  });

  test("always asks for encodings the transport can decode", async () => {
    const { transport, requests } = server({ [PAGE]: {} });

    await safeFetch(PAGE, {
      headers: { "Accept-Encoding": "zstd", "User-Agent": "Mine/1" },
      resolve,
      transport,
    });

    expect(requests[0]?.headers["accept-encoding"]).toBe("gzip, deflate, br");
    expect(requests[0]?.headers["user-agent"]).toBe("Mine/1");
  });

  test("a content type whitelist accepts a whole type", async () => {
    const { transport } = server({
      [PAGE]: { headers: { "content-type": "image/x-icon" } },
    });

    const icon = await safeFetch(PAGE, {
      contentTypes: ["image/*"],
      resolve,
      transport,
    });
    expect(icon.contentType).toBe("image/x-icon");
  });

  test("a HEAD request reads no body", async () => {
    const { transport } = server({ [PAGE]: {} });

    const response = await safeFetch(PAGE, {
      method: "HEAD",
      resolve,
      transport,
    });
    expect(response.body.byteLength).toBe(0);
  });
});

describe("safeFetch reading options", () => {
  const resolve = dns({ "links.example.com": [PUBLIC] });

  test("truncate keeps the first bytes instead of failing", async () => {
    const { transport, closed } = server({
      [PAGE]: {
        headers: { "content-type": "text/html", "content-length": "18" },
        body: chunks("<head>12", "34</head>", "<body>"),
      },
    });

    const page = await safeFetch(PAGE, {
      maxBytes: 10,
      truncate: true,
      resolve,
      transport,
    });

    expect(page.text()).toBe("<head>1234");
    expect(page.truncated).toBe(true);
    expect(closed()).toBe(1);
  });

  test("a body under the cap is not marked truncated", async () => {
    const { transport } = server({ [PAGE]: {} });

    const page = await safeFetch(PAGE, { truncate: true, resolve, transport });
    expect(page.truncated).toBe(false);
  });

  test("the cap can depend on the media type", async () => {
    const capFor = (type: string) => (type === "image/svg+xml" ? 8 : 1000);

    const svg = server({
      [PAGE]: {
        headers: { "content-type": "image/svg+xml" },
        body: chunks("<svg>...</svg>"),
      },
    });
    expect(
      await failure(
        safeFetch(PAGE, {
          maxBytes: capFor,
          resolve,
          transport: svg.transport,
        }),
      ),
    ).toBe("too_large");

    const png = server({
      [PAGE]: {
        headers: { "content-type": "image/png" },
        body: chunks("<png...bytes>"),
      },
    });
    const image = await safeFetch(PAGE, {
      maxBytes: capFor,
      resolve,
      transport: png.transport,
    });
    expect(image.body.byteLength).toBe(13);
  });

  test("names the charset", async () => {
    const { transport } = server({
      [PAGE]: {
        headers: { "content-type": 'text/html; Charset="ISO-8859-1"' },
      },
    });

    const page = await safeFetch(PAGE, { resolve, transport });
    expect(page.charset).toBe("iso-8859-1");
  });

  test("the caller's signal stops it, reported apart from the deadline", async () => {
    const stop = new AbortController();
    const pending = safeFetch(PAGE, {
      signal: stop.signal,
      resolve,
      transport: () => new Promise(() => {}),
    });
    stop.abort();

    expect(await failure(pending)).toBe("aborted");

    // an already stopped signal never reaches the network
    const { transport, requests } = server({ [PAGE]: {} });
    expect(
      await failure(
        safeFetch(PAGE, { signal: stop.signal, resolve, transport }),
      ),
    ).toBe("aborted");
    expect(requests).toHaveLength(0);
  });
});

describe("safeFetch for a webhook delivery (POST, no redirects)", () => {
  const HOOK = "http://hooks.example.com:8080/runa";
  const WEBHOOK: SafeFetchOptions = {
    method: "POST",
    requireHttps: false,
    allowedPorts: "any",
    allowIpLiterals: true,
    maxRedirects: 0,
    requireOk: true,
    maxBytes: 64 * 1024,
    truncate: true,
  };

  test("POSTs the signed body to the checked address", async () => {
    const { transport, requests } = server({
      [HOOK]: { status: 204, body: chunks() },
    });
    const body = JSON.stringify({ id: "evt_1" });

    const response = await safeFetch(HOOK, {
      ...WEBHOOK,
      body,
      headers: {
        "content-type": "application/json",
        "x-runa-signature": "sig",
      },
      resolve: dns({ "hooks.example.com": [PUBLIC] }),
      transport,
    });

    expect(response.status).toBe(204);
    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.addresses).toEqual([PUBLIC]);
    expect(new TextDecoder().decode(request?.body)).toBe(body);
    expect(request?.headers["content-length"]).toBe(String(body.length));
    expect(request?.headers["x-runa-signature"]).toBe("sig");
  });

  test("refuses a receiver that redirects, or resolves privately", async () => {
    const moved = server({
      [HOOK]: {
        status: 307,
        headers: { location: "http://169.254.169.254/latest" },
      },
    });
    expect(
      await failure(
        safeFetch(HOOK, {
          ...WEBHOOK,
          body: "{}",
          resolve: dns({ "hooks.example.com": [PUBLIC] }),
          transport: moved.transport,
        }),
      ),
    ).toBe("redirect");
    expect(moved.requests).toHaveLength(1);

    expect(
      await failure(
        safeFetch(HOOK, {
          ...WEBHOOK,
          body: "{}",
          resolve: dns({ "hooks.example.com": ["10.0.0.5"] }),
          transport: server({}).transport,
        }),
      ),
    ).toBe("blocked_address");
  });

  test("a receiver's error status fails the delivery", async () => {
    const { transport } = server({ [HOOK]: { status: 500 } });

    expect(
      await failure(
        safeFetch(HOOK, {
          ...WEBHOOK,
          body: "{}",
          resolve: dns({ "hooks.example.com": [PUBLIC] }),
          transport,
        }),
      ),
    ).toBe("bad_status");
  });
});

describe("safeFetch for a link reader (http or https, IPv4 preferred)", () => {
  test("pins IPv4 answers first and follows http redirects to public hosts", async () => {
    const { transport, requests } = server({
      "http://news.example.com/story": {
        status: 301,
        headers: { location: "https://news.example.com/story" },
      },
      "https://news.example.com/story": {},
    });

    const page = await safeFetch("http://news.example.com/story", {
      requireHttps: false,
      allowIpLiterals: true,
      maxRedirects: 3,
      requireOk: true,
      resolve: dns({ "news.example.com": [PUBLIC_V6, PUBLIC] }),
      transport,
    });

    expect(page.url.toString()).toBe("https://news.example.com/story");
    expect(requests.map((r) => r.addresses)).toEqual([
      [PUBLIC, PUBLIC_V6],
      [PUBLIC, PUBLIC_V6],
    ]);
  });

  test("any port, when the policy says so", async () => {
    const url = "https://shop.example.com:8443/item";
    const { transport } = server({ [url]: {} });

    const page = await safeFetch(url, {
      allowedPorts: "any",
      resolve: dns({ "shop.example.com": [PUBLIC] }),
      transport,
    });
    expect(page.status).toBe(200);
  });
});
