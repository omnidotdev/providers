import { describe, expect, it } from "bun:test";

import { createLowercaseRedirect, lowercaseRedirect } from "./lowercaseUrl";

describe("lowercaseRedirect", () => {
  it("lowercases the handle segment by default", () => {
    expect(lowercaseRedirect("/@ACME")).toBe("/@acme");
    expect(lowercaseRedirect("/@Acme/~/settings")).toBe("/@acme/~/settings");
  });

  it("lowercases the slug segments it is given", () => {
    expect(lowercaseRedirect("/@Acme/Roadmap", { segments: [0, 1] })).toBe(
      "/@acme/roadmap",
    );
    expect(
      lowercaseRedirect("/@acme/~/apps/My-App", { segments: [0, 3] }),
    ).toBe("/@acme/~/apps/my-app");
  });

  it("leaves keys, IDs, file names and unnamed segments alone", () => {
    expect(
      lowercaseRedirect("/@Acme/Roadmap/API-42", { segments: [0, 1] }),
    ).toBe("/@acme/roadmap/API-42");
    expect(
      lowercaseRedirect("/@Acme/Repo/blob/main/README.md", {
        segments: [0, 1],
      }),
    ).toBe("/@acme/repo/blob/main/README.md");
    // the handle is lowercase, and the slug is not named
    expect(lowercaseRedirect("/@acme/Roadmap")).toBeNull();
    expect(
      lowercaseRedirect("/@acme/roadmap/API-42", { segments: [0, 1] }),
    ).toBeNull();
  });

  it("keeps the query string and fragment exactly as sent", () => {
    expect(lowercaseRedirect("/@Acme?ref=Newsletter#Top")).toBe(
      "/@acme?ref=Newsletter#Top",
    );
    expect(lowercaseRedirect("/@Acme#Section?NotQuery")).toBe(
      "/@acme#Section?NotQuery",
    );
    expect(
      lowercaseRedirect("/@Acme/Board?token=AbC123", { segments: [0, 1] }),
    ).toBe("/@acme/board?token=AbC123");
  });

  it("returns null for an address that is already lowercase", () => {
    expect(lowercaseRedirect("/@acme")).toBeNull();
    expect(lowercaseRedirect("/@acme?ref=Newsletter")).toBeNull();
    expect(
      lowercaseRedirect("/@acme/roadmap", { segments: [0, 1] }),
    ).toBeNull();
    expect(lowercaseRedirect("/")).toBeNull();
  });

  it("keeps percent escapes as sent, so it never loops", () => {
    expect(lowercaseRedirect("/@%C3%A9")).toBeNull();
    expect(lowercaseRedirect("/@A%C3%A9")).toBe("/@a%C3%A9");
    expect(lowercaseRedirect("/@acme/Caf%C3%A9", { segments: [0, 1] })).toBe(
      "/@acme/caf%C3%A9",
    );
  });

  it("keeps the origin of an absolute URL", () => {
    expect(lowercaseRedirect("https://Blink.Omni.dev/@Acme?q=X")).toBe(
      "https://Blink.Omni.dev/@acme?q=X",
    );
    expect(lowercaseRedirect("https://blink.omni.dev/@acme")).toBeNull();
  });

  it("ignores segments the path does not have", () => {
    expect(lowercaseRedirect("/@acme", { segments: [0, 1, 5] })).toBeNull();
    expect(lowercaseRedirect("/@Acme", { segments: [0, -1] })).toBe("/@acme");
    expect(lowercaseRedirect("/@Acme/", { segments: [0, 1] })).toBe("/@acme/");
  });
});

describe("createLowercaseRedirect", () => {
  const redirect = (options: { href: string; statusCode: number }) => ({
    redirect: options,
  });

  /** What the hook threw for `href`, or undefined */
  const thrownFor = (
    hook: (ctx: { location: { href: string } }) => void,
    href: string,
  ) => {
    try {
      hook({ location: { href } });
      return undefined;
    } catch (error) {
      return error;
    }
  };

  it("throws a permanent redirect to the lowercase address", () => {
    const hook = createLowercaseRedirect({ redirect, segments: [0, 1] });

    expect(thrownFor(hook, "/@Acme/Roadmap/API-42?Tab=1#Top")).toEqual({
      redirect: { href: "/@acme/roadmap/API-42?Tab=1#Top", statusCode: 301 },
    });
  });

  it("lets a lowercase address through", () => {
    const hook = createLowercaseRedirect({ redirect });

    expect(thrownFor(hook, "/@acme/Roadmap")).toBeUndefined();
  });
});
