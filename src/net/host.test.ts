import { describe, expect, test } from "bun:test";
import { networkInterfaces } from "node:os";

import { SafeFetchError } from "./errors";
import { assertPublicHost } from "./host";

import type { SafeFetchErrorCode } from "./errors";
import type { Resolver } from "./host";

const PUBLIC = "93.184.216.34";
const PUBLIC_V6 = "2606:4700:4700::1111";

const dns =
  (table: Record<string, string[]>): Resolver =>
  async (hostname) => {
    const answers = table[hostname];
    if (!answers) throw new Error("ENOTFOUND");
    return answers;
  };

const refusal = async (
  host: string | URL,
  resolve: Resolver = dns({}),
): Promise<SafeFetchErrorCode | null> => {
  try {
    await assertPublicHost(host, { resolve });
    return null;
  } catch (err) {
    if (err instanceof SafeFetchError) return err.code;
    throw err;
  }
};

describe("assertPublicHost", () => {
  test("returns every checked address, IPv4 first", async () => {
    const addresses = await assertPublicHost("cdn.example.com", {
      resolve: dns({ "cdn.example.com": [PUBLIC_V6, PUBLIC] }),
    });

    expect(addresses).toEqual([PUBLIC, PUBLIC_V6]);
  });

  test("takes a URL, a bracketed literal, or a name with a root dot", async () => {
    const resolve = dns({ "cdn.example.com": [PUBLIC] });

    expect(
      await assertPublicHost(new URL("https://cdn.example.com:8443/a"), {
        resolve,
      }),
    ).toEqual([PUBLIC]);
    expect(await assertPublicHost("cdn.example.com.", { resolve })).toEqual([
      PUBLIC,
    ]);
    expect(await assertPublicHost(`[${PUBLIC_V6}]`)).toEqual([PUBLIC_V6]);
  });

  test("judges an IP literal as it is, without DNS", async () => {
    const resolve: Resolver = async () => {
      throw new Error("resolver consulted");
    };

    expect(await refusal(PUBLIC, resolve)).toBeNull();
    for (const literal of [
      "127.0.0.1",
      "[::1]",
      "169.254.169.254",
      "100.64.0.1",
      "[::ffff:10.0.0.1]",
      "[64:ff9b::a9fe:a9fe]",
    ])
      expect(await refusal(literal, resolve)).toBe("blocked_address");
  });

  test("screens private names before any lookup", async () => {
    let lookups = 0;
    const resolve: Resolver = async () => {
      lookups++;
      return [PUBLIC];
    };

    for (const host of [
      "localhost",
      "metadata",
      "kubernetes.default",
      "kubernetes.default.svc",
      "metadata.google.internal",
      "metadata.goog",
      "api.default.svc.cluster.local",
    ])
      expect(await refusal(host, resolve)).toBe("blocked_host");
    expect(lookups).toBe(0);
  });

  test("refuses a name with any private answer, including CGNAT and metadata", async () => {
    for (const answers of [
      ["10.0.0.5"],
      ["100.100.100.200"],
      ["169.254.169.254"],
      ["::ffff:169.254.169.254"],
      ["64:ff9b::7f00:1"],
      [PUBLIC, "192.168.1.1"],
    ])
      expect(
        await refusal("cdn.example.com", dns({ "cdn.example.com": answers })),
      ).toBe("blocked_address");
  });

  test("refuses a name that does not resolve", async () => {
    expect(await refusal("nowhere.example.com")).toBe("dns_failed");
    expect(
      await refusal("empty.example.com", dns({ "empty.example.com": [] })),
    ).toBe("dns_failed");
  });

  test("refuses this machine's own addresses, whatever their range", async () => {
    const own = Object.values(networkInterfaces())
      .flat()
      .map((entry) => entry?.address.split("%")[0])
      .filter((entry): entry is string => !!entry);

    for (const address of own)
      expect(
        await refusal(
          "self.example.com",
          dns({ "self.example.com": [address] }),
        ),
      ).toBe("blocked_address");
  });
});
