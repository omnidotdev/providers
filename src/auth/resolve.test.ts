import { beforeAll, describe, expect, it, spyOn } from "bun:test";

import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";

import {
  ACCESS_TOKEN_REFUSAL,
  AccessTokenRefusedError,
} from "./accessTokenRefused";
import { resetMissingAudienceWarning, resolveAccessToken } from "./resolve";
import { isAccessTokenRejected } from "./userInfoError";

import type { JWTPayload, JWTVerifyGetKey } from "jose";
import type { ResolveAccessTokenConfig } from "./resolve";

const ISSUER = "https://identity.example.dev";
const RESOURCE = "https://api.example.dev";
const OTHER_RESOURCE = "https://api.other.example.dev";
const MCP_RESOURCE = "https://mcp.example.dev/";
const USERINFO = `${ISSUER}/oauth2/userinfo`;
const INTROSPECT = `${ISSUER}/oauth2/introspect`;

let privateKey: CryptoKey;
let jwks: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair("EdDSA");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "EdDSA" };
  jwks = createLocalJWKSet({ keys: [jwk] });
});

const sign = async (payload: JWTPayload, typ?: string): Promise<string> =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: "EdDSA", kid: "k1", ...(typ ? { typ } : {}) })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(privateKey);

/** A Gatekeeper JWT access token */
const accessToken = (overrides: JWTPayload = {}) =>
  sign({
    iss: ISSUER,
    sub: "user-1",
    aud: [RESOURCE, USERINFO],
    azp: "example-app",
    scope: "openid profile email",
    ...overrides,
  });

type Call = { url: string; init?: RequestInit };

/**
 * Fake identity provider: userinfo answers `sub`, introspection reports the
 * token active only to `activeFor`
 */
const fakeIdp = (
  opts: { sub?: string; userinfoStatus?: number; activeFor?: string } = {},
) => {
  const calls: Call[] = [];
  const doFetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    calls.push({ url, init });

    if (url === INTROSPECT) {
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      const clientId = atob(auth.replace("Basic ", "")).split(":")[0];
      return Response.json(
        clientId === opts.activeFor
          ? { active: true, sub: opts.sub ?? "user-1", client_id: clientId }
          : { active: false },
      );
    }

    if (opts.userinfoStatus && opts.userinfoStatus !== 200) {
      return new Response("nope", { status: opts.userinfoStatus });
    }
    return Response.json({ sub: opts.sub ?? "user-1", email: "u@example.dev" });
  }) as typeof fetch;

  return { calls, doFetch };
};

const config = (
  doFetch: typeof fetch,
  overrides: Partial<ResolveAccessTokenConfig> = {},
): ResolveAccessTokenConfig => ({
  authBaseUrl: ISSUER,
  userinfoUrl: USERINFO,
  audience: RESOURCE,
  jwks,
  fetch: doFetch,
  ...overrides,
});

const expectRefused = async (promise: Promise<unknown>, code: string) => {
  const err = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AccessTokenRefusedError);
  expect((err as AccessTokenRefusedError).code).toBe(code as never);
  expect(isAccessTokenRejected(err)).toBe(true);
};

describe("resolveAccessToken", () => {
  describe("JWT access tokens", () => {
    it("accepts a token for this API and returns userinfo claims", async () => {
      const idp = fakeIdp();
      const claims = await resolveAccessToken(
        await accessToken(),
        config(idp.doFetch),
      );

      expect(claims.sub).toBe("user-1");
      expect(idp.calls.map((c) => c.url)).toEqual([USERINFO]);
    });

    it("accepts any of several audiences, ignoring a trailing slash", async () => {
      const idp = fakeIdp();
      const token = await accessToken({ aud: [MCP_RESOURCE, USERINFO] });

      const claims = await resolveAccessToken(
        token,
        config(idp.doFetch, {
          audience: [RESOURCE, "https://mcp.example.dev"],
        }),
      );

      expect(claims.sub).toBe("user-1");
    });

    it("splits a comma-separated audience string", async () => {
      const idp = fakeIdp();
      const claims = await resolveAccessToken(
        await accessToken(),
        config(idp.doFetch, { audience: ` ${OTHER_RESOURCE}, ${RESOURCE} ` }),
      );

      expect(claims.sub).toBe("user-1");
    });

    it("refuses a token signed with an algorithm other than EdDSA by default", async () => {
      const rsa = await generateKeyPair("RS256");
      const rsaJwks = createLocalJWKSet({
        keys: [
          { ...(await exportJWK(rsa.publicKey)), kid: "r1", alg: "RS256" },
        ],
      });
      const token = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: RESOURCE,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "RS256", kid: "r1" })
        .setIssuedAt()
        .setExpirationTime("10m")
        .sign(rsa.privateKey);
      const idp = fakeIdp();

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch, { jwks: rsaJwks })),
        ACCESS_TOKEN_REFUSAL.invalidToken,
      );
      expect(idp.calls).toHaveLength(0);

      const claims = await resolveAccessToken(
        token,
        config(idp.doFetch, { jwks: rsaJwks, algorithms: ["RS256"] }),
      );
      expect(claims.sub).toBe("user-1");
    });

    it("refuses a token minted for another API without calling userinfo", async () => {
      const idp = fakeIdp();
      const token = await accessToken({ aud: [OTHER_RESOURCE, USERINFO] });

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.invalidAudience,
      );
      expect(idp.calls).toHaveLength(0);
    });

    it("refuses an MCP server's token on the API", async () => {
      const idp = fakeIdp();
      const token = await accessToken({ aud: [MCP_RESOURCE, USERINFO] });

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.invalidAudience,
      );
    });

    it("refuses a token whose only audience is userinfo", async () => {
      const idp = fakeIdp();
      const token = await accessToken({ aud: USERINFO });

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.invalidAudience,
      );
    });

    it("refuses an ID token even when its audience matches", async () => {
      const idp = fakeIdp();
      const token = await sign({ iss: ISSUER, sub: "user-1", aud: RESOURCE });

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.notAccessToken,
      );
    });

    it("refuses a non access token type", async () => {
      const idp = fakeIdp();
      const token = await sign(
        { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
        "logout+jwt",
      );

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.invalidToken,
      );
    });

    it("refuses a token from another issuer", async () => {
      const idp = fakeIdp();
      const token = await accessToken({ iss: "https://evil.example.dev" });

      await expectRefused(
        resolveAccessToken(token, config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.invalidToken,
      );
      expect(idp.calls).toHaveLength(0);
    });

    it("refuses when userinfo answers for another subject", async () => {
      const idp = fakeIdp({ sub: "user-2" });

      await expectRefused(
        resolveAccessToken(await accessToken(), config(idp.doFetch)),
        ACCESS_TOKEN_REFUSAL.subjectMismatch,
      );
    });

    it("passes a userinfo refusal through as rejected", async () => {
      const idp = fakeIdp({ userinfoStatus: 401 });
      const err = await resolveAccessToken(
        await accessToken(),
        config(idp.doFetch),
      ).catch((e: unknown) => e);

      expect(isAccessTokenRejected(err)).toBe(true);
    });

    it("warns once and keeps the issuer-only check when no audience is set", async () => {
      resetMissingAudienceWarning();
      const warn = spyOn(console, "warn").mockImplementation(() => {});
      const idp = fakeIdp();
      const token = await accessToken({ aud: [OTHER_RESOURCE, USERINFO] });
      const legacy = config(idp.doFetch, { audience: undefined });

      const claims = await resolveAccessToken(token, legacy);
      await resolveAccessToken(token, legacy);

      expect(claims.sub).toBe("user-1");
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });

    it("keeps the old behavior exactly when no audience is set", async () => {
      const warn = spyOn(console, "warn").mockImplementation(() => {});
      const legacy = (doFetch: typeof fetch) =>
        config(doFetch, { audience: undefined });
      const logoutTyped = await sign(
        { iss: ISSUER, sub: "user-1", aud: OTHER_RESOURCE, scope: "openid" },
        "logout+jwt",
      );

      // No token type check and no subject match, as before
      expect(
        (await resolveAccessToken(logoutTyped, legacy(fakeIdp().doFetch))).sub,
      ).toBe("user-1");
      expect(
        (
          await resolveAccessToken(
            await accessToken(),
            legacy(fakeIdp({ sub: "user-2" }).doFetch),
          )
        ).sub,
      ).toBe("user-2");
      warn.mockRestore();
    });

    it("refuses every JWT when the audience is set but names nothing", async () => {
      for (const audience of ["", "/", [""], []]) {
        const idp = fakeIdp();

        await expectRefused(
          resolveAccessToken(
            await accessToken(),
            config(idp.doFetch, { audience }),
          ),
          ACCESS_TOKEN_REFUSAL.invalidAudience,
        );
        expect(idp.calls).toHaveLength(0);
      }
    });

    it("accepts an RFC 9068 at+jwt token type", async () => {
      const idp = fakeIdp();
      const token = await sign(
        {
          iss: ISSUER,
          sub: "user-1",
          aud: RESOURCE,
          scope: "openid",
        },
        "at+jwt",
      );

      expect((await resolveAccessToken(token, config(idp.doFetch))).sub).toBe(
        "user-1",
      );
    });

    it("reads an expired, badly signed or malformed JWT as refused", async () => {
      const other = await generateKeyPair("EdDSA");
      const expired = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: RESOURCE,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
        .sign(privateKey);
      const forged = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: RESOURCE,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
        .setExpirationTime("10m")
        .sign(other.privateKey);
      const noSub = await accessToken({ sub: undefined });

      for (const token of [expired, forged, "not.a.jwt", noSub]) {
        const idp = fakeIdp();
        await expectRefused(
          resolveAccessToken(token, config(idp.doFetch)),
          ACCESS_TOKEN_REFUSAL.invalidToken,
        );
        expect(idp.calls).toHaveLength(0);
      }
    });

    it("treats an unreadable key set as an outage, not a refusal", async () => {
      const idp = fakeIdp();
      const outage = Object.assign(new Error("JWKS timeout"), {
        code: "ERR_JWKS_TIMEOUT",
      });
      const failingJwks = (async () => {
        throw outage;
      }) as unknown as JWTVerifyGetKey;

      const err = await resolveAccessToken(
        await accessToken(),
        config(idp.doFetch, { jwks: failingJwks }),
      ).catch((e: unknown) => e);

      expect(err).toBe(outage);
      expect(isAccessTokenRejected(err)).toBe(false);
    });
  });

  describe("opaque access tokens", () => {
    it("accepts one userinfo answers for by default", async () => {
      const idp = fakeIdp();
      const claims = await resolveAccessToken(
        "opaque-token",
        config(idp.doFetch),
      );

      expect(claims.sub).toBe("user-1");
      expect(idp.calls.map((c) => c.url)).toEqual([USERINFO]);
    });

    it("passes a userinfo refusal of an opaque token through as rejected", async () => {
      const idp = fakeIdp({ userinfoStatus: 401 });
      const err = await resolveAccessToken(
        "opaque-token",
        config(idp.doFetch),
      ).catch((e: unknown) => e);

      expect(isAccessTokenRejected(err)).toBe(true);
    });

    it("refuses every opaque token when the API takes only JWTs", async () => {
      const idp = fakeIdp();

      await expectRefused(
        resolveAccessToken(
          "opaque-token",
          config(idp.doFetch, { opaqueTokens: "refuse" }),
        ),
        ACCESS_TOKEN_REFUSAL.opaqueRefused,
      );
      expect(idp.calls).toHaveLength(0);
    });

    it("accepts a token introspection reports active for one of the API's clients", async () => {
      const idp = fakeIdp({ activeFor: "cli" });
      const claims = await resolveAccessToken(
        "opaque-token",
        config(idp.doFetch, {
          opaqueTokens: {
            introspection: {
              clients: [
                { clientId: "app", clientSecret: "s1" },
                { clientId: "cli", clientSecret: "s2" },
              ],
            },
          },
        }),
      );

      expect(claims.sub).toBe("user-1");
      expect(idp.calls.map((c) => c.url)).toEqual([
        INTROSPECT,
        INTROSPECT,
        USERINFO,
      ]);
      expect(String(idp.calls[0]?.init?.body)).toContain("token=opaque-token");
    });

    it("refuses a token issued to another client", async () => {
      const idp = fakeIdp({ activeFor: "someone-else" });

      await expectRefused(
        resolveAccessToken(
          "opaque-token",
          config(idp.doFetch, {
            opaqueTokens: {
              introspection: {
                clients: [{ clientId: "app", clientSecret: "s1" }],
              },
            },
          }),
        ),
        ACCESS_TOKEN_REFUSAL.inactive,
      );
      expect(idp.calls.map((c) => c.url)).toEqual([INTROSPECT]);
    });

    it("refuses an introspection answer for another client or without a subject", async () => {
      const rule = {
        introspection: { clients: [{ clientId: "app", clientSecret: "s1" }] },
      };
      const answers = [
        { active: true, sub: "user-1", client_id: "someone-else" },
        { active: true, client_id: "app" },
        { active: true, sub: "user-1" },
      ];

      for (const answer of answers) {
        const doFetch = (async () =>
          Response.json(answer)) as unknown as typeof fetch;
        await expect(
          resolveAccessToken(
            "opaque-token",
            config(doFetch, { opaqueTokens: rule }),
          ),
        ).rejects.toBeInstanceOf(AccessTokenRefusedError);
      }
    });

    it("fails loudly, not as a refusal, when the API's own client is refused", async () => {
      const doFetch = (async () =>
        new Response("bad client", { status: 401 })) as unknown as typeof fetch;

      const err = await resolveAccessToken(
        "opaque-token",
        config(doFetch, {
          opaqueTokens: {
            introspection: {
              clients: [{ clientId: "app", clientSecret: "x" }],
            },
          },
        }),
      ).catch((e: unknown) => e);

      expect(isAccessTokenRejected(err)).toBe(false);
      expect((err as { status?: number }).status).toBe(500);
    });

    it("lets an introspection network failure through as an outage", async () => {
      const doFetch = (async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch;

      const err = await resolveAccessToken(
        "opaque-token",
        config(doFetch, {
          opaqueTokens: {
            introspection: {
              clients: [{ clientId: "app", clientSecret: "s" }],
            },
          },
        }),
      ).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(TypeError);
      expect(isAccessTokenRejected(err)).toBe(false);
    });

    it("refuses when introspection and userinfo disagree on the subject", async () => {
      const idp = fakeIdp({ activeFor: "app" });
      const doFetch = (async (
        input: string | URL | Request,
        init?: RequestInit,
      ) =>
        String(input) === USERINFO
          ? Response.json({ sub: "user-2" })
          : idp.doFetch(input, init)) as typeof fetch;

      await expectRefused(
        resolveAccessToken(
          "opaque-token",
          config(doFetch, {
            opaqueTokens: {
              introspection: {
                clients: [{ clientId: "app", clientSecret: "s" }],
              },
            },
          }),
        ),
        ACCESS_TOKEN_REFUSAL.subjectMismatch,
      );
    });
  });
});
