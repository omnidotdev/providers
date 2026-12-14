import { describe, expect, it } from "bun:test";

import { safeReturnPath, validateReturnSearch } from "./returnPath";

describe("safeReturnPath", () => {
  it("keeps a same-origin path with its query and hash", () => {
    expect(safeReturnPath("/case/3f2a?tab=history#notes")).toBe(
      "/case/3f2a?tab=history#notes",
    );
    expect(safeReturnPath("/@acme/~/billing")).toBe("/@acme/~/billing");
    expect(safeReturnPath("/")).toBe("/");
  });

  it("rejects anything that could leave the site", () => {
    for (const value of [
      "//evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "/javascript:alert(1)",
      "/\t/evil.example",
      "/\n/evil.example",
      "/a//b",
      "evil.example",
      `/${"a".repeat(2048)}`,
      "",
      undefined,
      null,
      42,
    ]) {
      expect(safeReturnPath(value)).toBeNull();
    }
  });
});

describe("validateReturnSearch", () => {
  it("keeps a safe return path", () => {
    expect(validateReturnSearch({ redirect: "/dashboard?x=1" })).toEqual({
      redirect: "/dashboard?x=1",
    });
  });

  it("drops a missing or unsafe one", () => {
    expect(validateReturnSearch({})).toEqual({});
    expect(validateReturnSearch({ redirect: "https://evil.example" })).toEqual(
      {},
    );
  });
});
