import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import { brotliCompressSync, gzipSync } from "node:zlib";

import { safeFetch } from "./safeFetch";
import { nodeTransport, pinnedLookup } from "./transport";

import type { IncomingHttpHeaders, Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { SafeFetchError } from "./errors";
import type { Transport } from "./transport";

const PUBLIC = "93.184.216.34";

/** A real local server; the tests pin names that do not exist to its address */
let server: Server;
let port = 0;
const seen: { path: string; headers: IncomingHttpHeaders }[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    seen.push({ path: request.url ?? "", headers: request.headers });

    switch (request.url) {
      case "/gzip":
        response.writeHead(200, {
          "content-type": "text/plain",
          "content-encoding": "gzip",
        });
        response.end(gzipSync("unzipped"));
        return;
      case "/br":
        response.writeHead(200, {
          "content-type": "text/plain",
          "content-encoding": "br",
        });
        response.end(brotliCompressSync("unbrotlied"));
        return;
      case "/bomb":
        // a few KB on the wire, far past the cap once decompressed
        response.writeHead(200, { "content-encoding": "gzip" });
        response.end(gzipSync(new Uint8Array(4 * 1024 * 1024)));
        return;
      case "/odd-encoding":
        response.writeHead(200, { "content-encoding": "compress" });
        response.end("?");
        return;
      case "/slow":
        response.writeHead(200, { "content-type": "text/plain" });
        response.write("first");
        // never finishes
        return;
      default:
        response.writeHead(200, { "content-type": "text/plain" });
        response.end(`hello ${request.method}`);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

/**
 * The real transport, with the checked public answer swapped for the local
 * server's address right before the socket opens
 */
const toLocalServer: Transport = (request) =>
  nodeTransport({ ...request, addresses: ["127.0.0.1"] });

const local = (path: string) => `http://pinned.example:${port}${path}`;
const LOCAL_POLICY = {
  requireHttps: false,
  allowedPorts: [] as number[],
  resolve: async () => [PUBLIC],
  transport: toLocalServer,
};

describe("nodeTransport", () => {
  test("connects to the pinned address and sends the URL's host", async () => {
    // pinned.example resolves nowhere, so only the pinned lookup can reach the server
    const response = await nodeTransport({
      url: new URL(local("/hello")),
      addresses: ["127.0.0.1"],
      method: "GET",
      headers: { "x-check": "1" },
      signal: new AbortController().signal,
    });

    const chunks: Uint8Array[] = [];
    for await (const chunk of response.body) chunks.push(chunk);
    response.close();

    expect(response.status).toBe(200);
    expect(Buffer.concat(chunks).toString()).toBe("hello GET");
    expect(seen.at(-1)?.headers.host).toBe(`pinned.example:${port}`);
    expect(seen.at(-1)?.headers["x-check"]).toBe("1");
  });

  test("fails rather than fall back to DNS when no pinned address fits", async () => {
    await expect(
      nodeTransport({
        url: new URL(local("/hello")),
        addresses: [],
        method: "GET",
        headers: {},
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow();
  });
});

describe("safeFetch over the real transport", () => {
  test("reads a body through the pinned socket", async () => {
    const response = await safeFetch(local("/hello"), {
      ...LOCAL_POLICY,
      allowedPorts: [port],
    });

    expect(response.text()).toBe("hello GET");
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(seen.at(-1)?.headers["accept-encoding"]).toBe("gzip, deflate, br");
  });

  test("decodes gzip and brotli", async () => {
    const policy = { ...LOCAL_POLICY, allowedPorts: [port] };

    expect((await safeFetch(local("/gzip"), policy)).text()).toBe("unzipped");
    expect((await safeFetch(local("/br"), policy)).text()).toBe("unbrotlied");
  });

  test("the size cap counts decompressed bytes", async () => {
    const error = await safeFetch(local("/bomb"), {
      ...LOCAL_POLICY,
      allowedPorts: [port],
      maxBytes: 64 * 1024,
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("too_large");
  });

  test("an encoding it cannot decode is a network failure", async () => {
    const error = await safeFetch(local("/odd-encoding"), {
      ...LOCAL_POLICY,
      allowedPorts: [port],
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("network");
  });

  test("a body that never finishes runs into the deadline", async () => {
    const error = await safeFetch(local("/slow"), {
      ...LOCAL_POLICY,
      allowedPorts: [port],
      timeoutMs: 100,
    }).catch((err: unknown) => err);

    expect((error as SafeFetchError).code).toBe("timeout");
  });

  test("a trusted host is called as entered", async () => {
    const response = await safeFetch(`http://127.0.0.1:${port}/hello`, {
      trustedHosts: ["127.0.0.1"],
      resolve: async () => {
        throw new Error("resolver consulted");
      },
    });

    expect(response.text()).toBe("hello GET");
  });
});

describe("pinnedLookup", () => {
  const addresses = ["2606:4700:4700::1111", PUBLIC];

  test("answers with the checked addresses, whatever name is asked", () => {
    const lookup = pinnedLookup(addresses);

    lookup("anything.example", { all: true }, (err, answer) => {
      expect(err).toBeNull();
      expect(answer).toEqual([
        { address: "2606:4700:4700::1111", family: 6 },
        { address: PUBLIC, family: 4 },
      ]);
    });
    lookup("anything.example", { family: 4 }, (err, answer, family) => {
      expect(err).toBeNull();
      expect(answer).toBe(PUBLIC);
      expect(family).toBe(4);
    });
    lookup("anything.example", { family: "IPv6" }, (err, answer, family) => {
      expect(err).toBeNull();
      expect(answer).toBe("2606:4700:4700::1111");
      expect(family).toBe(6);
    });
  });

  test("errors rather than fall back to DNS when nothing matches", () => {
    pinnedLookup([])("anything.example", {}, (err) => {
      expect(err).toBeInstanceOf(Error);
    });
    pinnedLookup([PUBLIC])("anything.example", { family: 6 }, (err) => {
      expect(err).toBeInstanceOf(Error);
    });
  });
});
