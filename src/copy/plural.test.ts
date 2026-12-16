import { describe, expect, test } from "bun:test";

import { formatCount, pluralize } from "./plural";

describe("pluralize", () => {
  test("uses the plural for zero", () => {
    expect(pluralize(0, "visit")).toBe("visits");
  });

  test("uses the singular for one", () => {
    expect(pluralize(1, "visit")).toBe("visit");
  });

  test("uses the plural for two", () => {
    expect(pluralize(2, "visit")).toBe("visits");
  });

  test("uses the singular for negative one and the plural for other negatives", () => {
    expect(pluralize(-1, "day")).toBe("day");
    expect(pluralize(-2, "day")).toBe("days");
  });

  test("uses the plural for fractions", () => {
    expect(pluralize(1.5, "hour")).toBe("hours");
    expect(pluralize(0.5, "hour")).toBe("hours");
  });

  test("uses an explicit plural for irregular nouns", () => {
    expect(pluralize(0, "person", "people")).toBe("people");
    expect(pluralize(1, "person", "people")).toBe("person");
    expect(pluralize(2, "person", "people")).toBe("people");
    expect(pluralize(2, "repository", "repositories")).toBe("repositories");
  });
});

describe("formatCount", () => {
  test("formats zero, one, and two", () => {
    expect(formatCount(0, "visit")).toBe("0 visits");
    expect(formatCount(1, "visit")).toBe("1 visit");
    expect(formatCount(2, "visit")).toBe("2 visits");
  });

  test("formats negatives", () => {
    expect(formatCount(-1, "day")).toBe("-1 day");
    expect(formatCount(-3, "day")).toBe("-3 days");
  });

  test("formats irregular plurals", () => {
    expect(formatCount(1, "person", "people")).toBe("1 person");
    expect(formatCount(12, "person", "people")).toBe("12 people");
  });

  test("groups thousands", () => {
    expect(formatCount(1234, "visit")).toBe("1,234 visits");
  });

  test("formats the number in the given locale", () => {
    expect(formatCount(1234, "visit", undefined, "de-DE")).toBe("1.234 visits");
  });

  test("keeps English noun rules in any locale", () => {
    // French treats 0 as singular, but the noun forms are English
    expect(formatCount(0, "visit", undefined, "fr-FR")).toBe("0 visits");
  });
});
