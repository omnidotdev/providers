import { describe, expect, it } from "bun:test";

import {
  CONTENT_REFUSED,
  CONTENT_SUPPORT_EMAIL,
  CONTENT_UNDER_REVIEW,
  SCREENING_UNAVAILABLE,
  contentCheckCodeOf,
  contentCheckCopy,
  contentCheckGraphQLCode,
  contentCheckMessage,
  contentCheckRefusal,
  contentReviewMessage,
  isContentCheckCode,
  toContentCheckCode,
} from "./index";

import type { ContentKind } from "./index";

const KINDS: ContentKind[] = [
  "image",
  "attached-image",
  "video",
  "text",
  "content",
];

/** Words that would leak how the check works */
const LEAKS = [
  /see less/i,
  /say less/i,
  /heimdall/i,
  /moderat/i,
  /categor/i,
  /score/i,
  /case/i,
  /verdict/i,
  /nsfw/i,
  /flagged/i,
];

describe("content check copy", () => {
  it("uses the shared codes", () => {
    expect(CONTENT_REFUSED).toBe("content_refused");
    expect(SCREENING_UNAVAILABLE).toBe("screening_unavailable");
    expect(CONTENT_SUPPORT_EMAIL).toBe("support@omni.dev");
  });

  it("says an image didn't pass Omni's content check, with a next step and support", () => {
    const copy = contentCheckCopy(CONTENT_REFUSED, { kind: "image" });

    expect(copy.code).toBe("content_refused");
    expect(copy.summary).toBe("This image didn't pass Omni's content check.");
    expect(copy.nextStep).toBe("Try a different image.");
    expect(copy.supportEmail).toBe("support@omni.dev");
    expect(copy.supportLine).toBe(`${copy.supportLead} ${copy.supportEmail}.`);
    expect(copy.message).toBe(
      "This image didn't pass Omni's content check. Try a different image. If you think this is a mistake, contact support@omni.dev.",
    );
  });

  it("words each kind of content", () => {
    expect(contentCheckMessage(CONTENT_REFUSED, { kind: "video" })).toBe(
      "This video didn't pass Omni's content check. Try a different video. If you think this is a mistake, contact support@omni.dev.",
    );
    expect(contentCheckMessage(CONTENT_REFUSED, { kind: "text" })).toBe(
      "This text didn't pass Omni's content check. Try different wording. If you think this is a mistake, contact support@omni.dev.",
    );
    expect(contentCheckMessage(CONTENT_REFUSED)).toBe(
      "This didn't pass Omni's content check. Try something different. If you think this is a mistake, contact support@omni.dev.",
    );
  });

  it("says nothing was charged when asked, before the support line", () => {
    expect(
      contentCheckMessage(CONTENT_REFUSED, {
        kind: "attached-image",
        nothingCharged: true,
      }),
    ).toBe(
      "One of the attached images didn't pass Omni's content check. Remove it and try a different one. Nothing was charged. If you think this is a mistake, contact support@omni.dev.",
    );
  });

  it("keeps screening being unavailable apart from a refusal", () => {
    const copy = contentCheckCopy(SCREENING_UNAVAILABLE, { kind: "image" });

    expect(copy.code).toBe("screening_unavailable");
    expect(copy.message).toBe(
      "This image couldn't be checked right now. Try again in a moment.",
    );
    expect(copy.supportEmail).toBeUndefined();
    expect(copy.supportLead).toBeUndefined();
    expect(copy.message).not.toContain("didn't pass");

    expect(
      contentCheckMessage(SCREENING_UNAVAILABLE, {
        kind: "attached-image",
        nothingCharged: true,
      }),
    ).toBe(
      "The attached images couldn't be checked right now. Try again in a moment, or send without them. Nothing was charged.",
    );
  });

  it("never names how the check works, in any kind or code", () => {
    for (const kind of KINDS) {
      for (const code of [CONTENT_REFUSED, SCREENING_UNAVAILABLE] as const) {
        const { message } = contentCheckCopy(code, {
          kind,
          nothingCharged: true,
        });
        for (const leak of LEAKS) expect(message).not.toMatch(leak);
        expect(message).not.toContain("—");
      }
    }
  });

  it("builds a refusal body with the right status", () => {
    expect(contentCheckRefusal(CONTENT_REFUSED, { kind: "image" })).toEqual({
      ok: false,
      status: 422,
      code: "content_refused",
      error: contentCheckMessage(CONTENT_REFUSED, { kind: "image" }),
    });
    expect(contentCheckRefusal(SCREENING_UNAVAILABLE).status).toBe(503);
  });

  it("gives the GraphQL form of each code", () => {
    expect(contentCheckGraphQLCode(CONTENT_REFUSED)).toBe("CONTENT_REFUSED");
    expect(contentCheckGraphQLCode(SCREENING_UNAVAILABLE)).toBe(
      "SCREENING_UNAVAILABLE",
    );
  });
});

describe("reading a content check code", () => {
  it("knows the shared codes", () => {
    expect(isContentCheckCode("content_refused")).toBe(true);
    expect(isContentCheckCode("screening_unavailable")).toBe(true);
    expect(isContentCheckCode("CONTENT_REFUSED")).toBe(false);
    expect(isContentCheckCode(undefined)).toBe(false);
  });

  it("reads GraphQL and older codes as the shared ones", () => {
    expect(toContentCheckCode("CONTENT_REFUSED")).toBe("content_refused");
    expect(toContentCheckCode("SCREENING_UNAVAILABLE")).toBe(
      "screening_unavailable",
    );
    expect(toContentCheckCode("image_refused")).toBe("content_refused");
    expect(toContentCheckCode("image_rejected")).toBe("content_refused");
    expect(toContentCheckCode("CONTENT_FLAGGED")).toBe("content_refused");
    expect(toContentCheckCode("image_check_unavailable")).toBe(
      "screening_unavailable",
    );
    expect(toContentCheckCode("MODERATION_UNAVAILABLE")).toBe(
      "screening_unavailable",
    );
    expect(toContentCheckCode("halo_limit")).toBeNull();
    expect(toContentCheckCode(42)).toBeNull();
  });

  it("finds the code on an error, a response body, or a GraphQL error", () => {
    expect(
      contentCheckCodeOf(
        Object.assign(new Error("x"), { code: "content_refused" }),
      ),
    ).toBe("content_refused");
    expect(contentCheckCodeOf({ code: "image_refused", error: "x" })).toBe(
      "content_refused",
    );
    expect(
      contentCheckCodeOf({ extensions: { code: "SCREENING_UNAVAILABLE" } }),
    ).toBe("screening_unavailable");
    expect(
      contentCheckCodeOf({
        response: {
          errors: [{ message: "x", extensions: { code: "CONTENT_REFUSED" } }],
        },
      }),
    ).toBe("content_refused");
    expect(
      contentCheckCodeOf(
        new Error("wrapped", {
          cause: { code: "screening_unavailable" },
        }),
      ),
    ).toBe("screening_unavailable");
    expect(contentCheckCodeOf(new Error("plain"))).toBeNull();
    expect(contentCheckCodeOf(null)).toBeNull();
    expect(contentCheckCodeOf("content_refused")).toBe("content_refused");
  });
});

describe("content under review", () => {
  it("says it is waiting, not refused, and that word will come", () => {
    const copy = contentCheckCopy(CONTENT_UNDER_REVIEW, { kind: "image" });

    expect(copy.message).toBe(
      "Your image is under review. It will be added once it's approved, and we'll let you know.",
    );
    expect(copy.supportEmail).toBeUndefined();
  });

  it("is a shared code everywhere: REST, GraphQL and readers", () => {
    expect(
      contentCheckRefusal(CONTENT_UNDER_REVIEW, { kind: "image" }),
    ).toMatchObject({ status: 422, code: "under_review" });
    expect(contentCheckGraphQLCode(CONTENT_UNDER_REVIEW)).toBe("UNDER_REVIEW");
    expect(
      contentCheckCodeOf({
        response: { errors: [{ extensions: { code: "UNDER_REVIEW" } }] },
      }),
    ).toBe(CONTENT_UNDER_REVIEW);
  });

  it("tells the person how every review ended, without leaking the check", () => {
    for (const kind of KINDS) {
      const messages = [
        contentReviewMessage("approved", { kind }),
        contentReviewMessage("approved", { kind, notAdded: true }),
        contentReviewMessage("refused", { kind }),
        contentReviewMessage("expired", { kind }),
      ];

      expect(new Set(messages).size).toBe(4);
      for (const message of messages)
        for (const leak of LEAKS) expect(message).not.toMatch(leak);
    }
    expect(contentReviewMessage("refused", { kind: "image" })).toBe(
      "Your image was reviewed and can't be used. Try a different image. If you think this is a mistake, contact support@omni.dev.",
    );
  });
});
