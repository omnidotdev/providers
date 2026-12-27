import { describe, expect, it } from "bun:test";

import {
  getApprovedImage,
  getImageReview,
  imageReviewHash,
} from "./imageReview";

const BYTES = new Uint8Array([1, 2, 3]);

const configFor = (respond: (url: string) => Response | Promise<Response>) => ({
  url: "https://seeless.test/",
  apiKey: "key",
  fetchImpl: (async (input: string | URL | Request) =>
    respond(String(input))) as unknown as typeof fetch,
});

describe("getImageReview", () => {
  it("reads the decision for the image's hash", async () => {
    const hash = await imageReviewHash(BYTES);
    let asked = "";
    const status = await getImageReview(
      hash,
      configFor((url) => {
        asked = url;
        return Response.json({ status: "approved" });
      }),
    );

    expect(status).toBe("approved");
    expect(asked).toBe(`https://seeless.test/v1/reviews/${hash}`);
  });

  it("tells a missing review from one it can't ask about", async () => {
    const answers: [() => Response | Promise<Response>, string][] = [
      [() => new Response(null, { status: 404 }), "missing"],
      [() => new Response(null, { status: 500 }), "unknown"],
      [() => Response.json({ status: "something new" }), "unknown"],
      [() => Promise.reject(new Error("down")), "unknown"],
    ];

    for (const [respond, expected] of answers)
      expect(await getImageReview("h", configFor(respond))).toBe(
        expected as never,
      );
    expect(
      await getImageReview("h", { url: undefined, apiKey: undefined }),
    ).toBe("unknown");
  });
});

describe("getApprovedImage", () => {
  it("returns the bytes only when they are the ones that were held", async () => {
    const config = configFor(() => new Response(BYTES));

    expect(
      await getApprovedImage(await imageReviewHash(BYTES), config),
    ).toEqual(BYTES);
    expect(await getApprovedImage("another", config)).toBeNull();
  });

  it("is null once no longer kept, and unknown in an outage", async () => {
    expect(
      await getApprovedImage(
        "h",
        configFor(() => new Response(null, { status: 404 })),
      ),
    ).toBeNull();
    expect(
      await getApprovedImage(
        "h",
        configFor(() => new Response(null, { status: 503 })),
      ),
    ).toBe("unknown");
  });
});
