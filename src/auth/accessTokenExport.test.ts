import { describe, expect, it } from "bun:test";

import * as graphql from "../graphql";
import * as root from "../index";
import * as auth from "./index";

describe("access token verifier exports", () => {
  it("is the same verifier and error class from every entry", () => {
    for (const entry of [root, auth]) {
      expect(entry.createAccessTokenVerifier).toBe(
        graphql.createAccessTokenVerifier,
      );
      expect(entry.AuthenticationError).toBe(graphql.AuthenticationError);
      expect(entry.createAuthQueryClient).toBe(graphql.createAuthQueryClient);
    }
  });
});
