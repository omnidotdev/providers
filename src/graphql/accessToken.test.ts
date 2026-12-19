import { beforeAll, describe, expect, it, spyOn } from "bun:test";

import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";

import {
  ACCESS_TOKEN_ERROR,
  createAccessTokenVerifier,
  resolveAccessTokenMode,
} from "./accessToken";
import { AuthenticationError, createAuthQueryClient } from "./authentication";

import type { JWTPayload, JWTVerifyGetKey } from "jose";

const ISSUER = "https://identity.example.dev";
const RESOURCE = "https://api.example.dev";
const CLIENT_ID = "example-app-client";

let privateKey: CryptoKey;
let jwks: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair("EdDSA");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "EdDSA" };
  jwks = createLocalJWKSet({ keys: [jwk] });
});

/** Sign a token the way Gatekeeper does */
const sign = async (
  payload: JWTPayload,
  header: { typ?: string; key?: CryptoKey } = {},
): Promise<string> =>
  new SignJWT(payload)
    .setProtectedHeader({
      alg: "EdDSA",
      kid: "k1",
      ...(header.typ ? { typ: header.typ } : {}),
    })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(header.key ?? privateKey);

/** A Gatekeeper JWT access token for a registered resource */
const accessToken = (overrides: JWTPayload = {}) =>
  sign({
    iss: ISSUER,
    sub: "user-1",
    aud: [RESOURCE, `${ISSUER}/oauth2/userinfo`],
    azp: CLIENT_ID,
    scope: "openid profile email",
    ...overrides,
  });

/** A Gatekeeper ID token: audience is the client id, no scope */
const idToken = (overrides: JWTPayload = {}) =>
  sign({
    iss: ISSUER,
    sub: "user-1",
    aud: CLIENT_ID,
    nonce: "n",
    acr: "urn:mace:incommon:iap:bronze",
    email: "user@example.dev",
    ...overrides,
  });

type Userinfo = { status: number; body?: unknown } | "network-error";

/** Fake userinfo endpoint that records the tokens it was asked about */
const fakeUserinfo = (respond: (token: string) => Userinfo) => {
  const calls: string[] = [];
  const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const token = String(headers.Authorization).replace("Bearer ", "");
    calls.push(token);
    const result = respond(token);
    if (result === "network-error") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(result.body ?? {}), {
      status: result.status,
    });
  }) as typeof fetch;

  return { calls, fetchFn };
};

const ok = (sub = "user-1"): Userinfo => ({
  status: 200,
  body: { sub, email: "user@example.dev" },
});

const expectCode = async (promise: Promise<unknown>, code: string) => {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AuthenticationError);
  expect((err as AuthenticationError).code).toBe(code);
};

describe("createAccessTokenVerifier", () => {
  it("accepts a JWT access token for the API's resource", async () => {
    const userinfo = fakeUserinfo(() => ok());
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: userinfo.fetchFn,
    });

    const { claims, jwt } = await verifier.verify(await accessToken());

    expect(claims.sub).toBe("user-1");
    expect(jwt?.azp).toBe(CLIENT_ID);
    expect(userinfo.calls).toHaveLength(1);
  });

  it("matches the audience with or without a trailing slash", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: [`${RESOURCE}/`],
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    const { claims } = await verifier.verify(await accessToken());
    expect(claims.sub).toBe("user-1");
  });

  it("refuses an ID token without asking userinfo", async () => {
    const userinfo = fakeUserinfo(() => ok());
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: userinfo.fetchFn,
    });

    await expectCode(
      verifier.verify(await idToken()),
      ACCESS_TOKEN_ERROR.invalidAudience,
    );
    expect(userinfo.calls).toHaveLength(0);
  });

  it("refuses an ID token even when its audience is accepted", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: [RESOURCE, CLIENT_ID],
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    await expectCode(
      verifier.verify(await idToken()),
      ACCESS_TOKEN_ERROR.notAccessToken,
    );
  });

  it("refuses an access token minted for another API", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    await expectCode(
      verifier.verify(
        await accessToken({ aud: "https://api.other.example.dev" }),
      ),
      ACCESS_TOKEN_ERROR.invalidAudience,
    );
  });

  it("refuses every JWT when the API has no registered resource", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    await expectCode(
      verifier.verify(await accessToken()),
      ACCESS_TOKEN_ERROR.invalidAudience,
    );
    await expectCode(
      verifier.verify(await idToken()),
      ACCESS_TOKEN_ERROR.invalidAudience,
    );
  });

  it("refuses a JWT from another issuer", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    await expectCode(
      verifier.verify(await accessToken({ iss: "https://evil.example.dev" })),
      ACCESS_TOKEN_ERROR.invalidToken,
    );
  });

  it("refuses a JWT signed by an unknown key", async () => {
    const other = await generateKeyPair("EdDSA");
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    const forged = await sign(
      { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
      { key: other.privateKey },
    );

    await expectCode(verifier.verify(forged), ACCESS_TOKEN_ERROR.invalidToken);
  });

  it("reports an unreadable key set as an outage, not a bad token", async () => {
    const userinfo = fakeUserinfo(() => ok());
    const failingJwks = (async () => {
      throw Object.assign(new Error("JWKS timeout"), {
        code: "ERR_JWKS_TIMEOUT",
      });
    }) as unknown as JWTVerifyGetKey;
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks: failingJwks,
      fetch: userinfo.fetchFn,
    });

    const err = await verifier.verify(await accessToken()).catch((e) => e);

    expect(err).toBeInstanceOf(AuthenticationError);
    expect(err.code).toBe(ACCESS_TOKEN_ERROR.userinfoUnavailable);
  });

  it("accepts an RFC 9068 at+jwt token type", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    const { claims } = await verifier.verify(
      await sign(
        {
          iss: ISSUER,
          sub: "user-1",
          aud: RESOURCE,
          azp: CLIENT_ID,
          scope: "openid",
        },
        { typ: "application/at+jwt" },
      ),
    );

    expect(claims.sub).toBe("user-1");
  });

  it("refuses a JWT with a non-access token type", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
    });

    const logoutToken = await sign(
      { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
      { typ: "logout+jwt" },
    );

    await expectCode(
      verifier.verify(logoutToken),
      ACCESS_TOKEN_ERROR.invalidToken,
    );
  });

  it("validates an opaque token through userinfo", async () => {
    const userinfo = fakeUserinfo(() => ok());
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: userinfo.fetchFn,
    });

    const { claims, jwt } = await verifier.verify("opaque-token");

    expect(claims.sub).toBe("user-1");
    expect(jwt).toBeNull();
    expect(verifier.getCachedClaims("opaque-token")?.sub).toBe("user-1");
  });

  it("refuses an opaque token userinfo rejects", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: fakeUserinfo(() => ({ status: 401 })).fetchFn,
    });

    await expectCode(
      verifier.verify("revoked-token"),
      ACCESS_TOKEN_ERROR.userinfoRejected,
    );
  });

  it("refuses a JWT whose userinfo describes another subject", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok("someone-else")).fetchFn,
    });

    await expectCode(
      verifier.verify(await accessToken()),
      ACCESS_TOKEN_ERROR.subjectMismatch,
    );
  });

  it("reuses userinfo claims within the cache window", async () => {
    const userinfo = fakeUserinfo(() => ok());
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: userinfo.fetchFn,
    });

    await verifier.verify("opaque-token");
    await verifier.verify("opaque-token");

    expect(userinfo.calls).toHaveLength(1);
  });

  it("stops accepting a token once userinfo refuses it", async () => {
    let revoked = false;
    const userinfo = fakeUserinfo(() => (revoked ? { status: 401 } : ok()));
    const queryClient = createAuthQueryClient();
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: userinfo.fetchFn,
      queryClient,
    });

    await verifier.verify("opaque-token");
    revoked = true;
    // the cached claims go stale (30 s in production)
    await queryClient.invalidateQueries();

    await expectCode(
      verifier.verify("opaque-token"),
      ACCESS_TOKEN_ERROR.userinfoRejected,
    );
  });

  it("keeps the last good claims through a userinfo outage", async () => {
    let down = false;
    const userinfo = fakeUserinfo(() => (down ? "network-error" : ok()));
    const queryClient = createAuthQueryClient();
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: userinfo.fetchFn,
      queryClient,
    });

    await verifier.verify("opaque-token");
    down = true;
    await queryClient.invalidateQueries();

    const { claims } = await verifier.verify("opaque-token");
    expect(claims.sub).toBe("user-1");
    expect(userinfo.calls).toHaveLength(2);
  });

  it("never serves cached claims after a refusal, even in a later outage", async () => {
    let state: "ok" | "revoked" | "down" = "ok";
    const userinfo = fakeUserinfo(() =>
      state === "ok"
        ? ok()
        : state === "revoked"
          ? { status: 401 }
          : "network-error",
    );
    const queryClient = createAuthQueryClient();
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: userinfo.fetchFn,
      queryClient,
    });

    await verifier.verify("opaque-token");
    state = "revoked";
    await queryClient.invalidateQueries();
    await expectCode(
      verifier.verify("opaque-token"),
      ACCESS_TOKEN_ERROR.userinfoRejected,
    );
    expect(verifier.getCachedClaims("opaque-token")).toBeUndefined();

    state = "down";
    await expectCode(
      verifier.verify("opaque-token"),
      ACCESS_TOKEN_ERROR.userinfoUnavailable,
    );
  });

  it("treats a 429 as an outage and a 400 as a refusal", async () => {
    let status = 200;
    const queryClient = createAuthQueryClient();
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: fakeUserinfo(() => (status === 200 ? ok() : { status })).fetchFn,
      queryClient,
    });

    await verifier.verify("opaque-token");
    status = 429;
    await queryClient.invalidateQueries();
    const { claims } = await verifier.verify("opaque-token");
    expect(claims.sub).toBe("user-1");

    status = 400;
    await expectCode(
      verifier.verify("opaque-token"),
      ACCESS_TOKEN_ERROR.userinfoRejected,
    );
  });

  it("reports an outage for a token it never resolved", async () => {
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      opaqueClients: "any",
      jwks,
      fetch: fakeUserinfo(() => ({ status: 503 })).fetchFn,
    });

    await expectCode(
      verifier.verify("new-token"),
      ACCESS_TOKEN_ERROR.userinfoUnavailable,
    );
  });
});

const OTHER_RESOURCE = "https://api.other.example.dev";
const MCP_RESOURCE = "https://mcp.example.dev/";

/** A logger that records what the verifier says */
const recordingLogger = () => {
  const info: string[] = [];
  const warn: string[] = [];
  return {
    info,
    warn,
    logger: {
      info: (message: string) => info.push(message),
      warn: (message: string) => warn.push(message),
    },
  };
};

/** Userinfo answering for an opaque token issued to `azp` */
const okFrom = (azp?: string, sub = "user-1"): Userinfo => ({
  status: 200,
  body: { sub, email: "user@example.dev", ...(azp ? { azp } : {}) },
});

describe("createAccessTokenVerifier policy modes", () => {
  const verifierFor = (
    mode: "log" | "enforce",
    respond: (token: string) => Userinfo = () => ok(),
    extra: Partial<Parameters<typeof createAccessTokenVerifier>[0]> = {},
  ) => {
    const log = recordingLogger();
    const userinfo = fakeUserinfo(respond);
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: userinfo.fetchFn,
      mode,
      logger: log.logger,
      ...extra,
    });
    return { verifier, log, userinfo };
  };

  it("logs its effective mode, audiences and clients once at creation", () => {
    const { log } = verifierFor("log", undefined, {
      clientIds: "app-1, app-2",
    });

    expect(log.info).toHaveLength(1);
    expect(log.info[0]).toContain("mode=log");
    expect(log.info[0]).toContain(RESOURCE);
    expect(log.info[0]).toContain("clients=app-1,app-2");
    expect(log.warn).toHaveLength(0);
  });

  it("says at creation that enforce mode with no client ids refuses opaque tokens, as an error", () => {
    const errors: string[] = [];
    const log = recordingLogger();
    createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
      mode: "enforce",
      logger: {
        ...log.logger,
        error: (message: string) => errors.push(message),
      },
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("AUTH_CLIENT_IDS is not set");
    expect(errors[0]).toContain("refused");
  });

  it("warns at creation in log mode when no client ids are set", () => {
    const { log } = verifierFor("log");
    expect(log.warn.join(" ")).toContain("AUTH_CLIENT_IDS is not set");
  });

  it("keeps accepting opaque tokens from any client when mode is unset, with an error at creation", async () => {
    const errors: string[] = [];
    const userinfo = fakeUserinfo(() => okFrom("anyone"));
    const log = recordingLogger();
    const verifier = createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: userinfo.fetchFn,
      logger: {
        ...log.logger,
        error: (message: string) => errors.push(message),
      },
    });

    expect((await verifier.verify("opaque")).claims.sub).toBe("user-1");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("AUTH_CLIENT_IDS is not set");
    expect(errors[0]).toContain("accepted");
  });

  it("calls the logger's error method on the logger itself", () => {
    const logger = {
      errors: [] as string[],
      info() {},
      warn() {},
      error(this: { errors: string[] }, message: string) {
        this.errors.push(message);
      },
    };
    createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      mode: "enforce",
      logger,
    });
    expect(logger.errors).toHaveLength(1);
  });

  it("gives a caller that sets no policy only the opaque token line, not the info line", () => {
    const log = recordingLogger();
    createAccessTokenVerifier({
      authBaseUrl: ISSUER,
      audience: RESOURCE,
      jwks,
      fetch: fakeUserinfo(() => ok()).fetchFn,
      logger: log.logger,
    });

    expect(log.info).toHaveLength(0);
    expect(log.warn).toHaveLength(1);
    expect(log.warn[0]).toContain("AUTH_CLIENT_IDS is not set");
  });

  it("says nothing about clients when opaque tokens from any client are opted into", () => {
    const { log } = verifierFor("enforce", undefined, {
      opaqueClients: "any",
    });
    expect(log.warn).toHaveLength(0);
    expect(log.info[0]).toContain("clients=(any)");
  });

  it("splits a comma-separated audience string", async () => {
    const { verifier } = verifierFor("enforce", undefined, {
      audience: ` ${OTHER_RESOURCE} , ${RESOURCE}/ ,`,
      opaqueClients: "any",
    });
    const { jwt } = await verifier.verify(await accessToken());
    expect(jwt?.sub).toBe("user-1");
  });

  it("refuses a JWT signed with an algorithm other than EdDSA by default", async () => {
    const rsa = await generateKeyPair("RS256");
    const rsaJwks = createLocalJWKSet({
      keys: [{ ...(await exportJWK(rsa.publicKey)), kid: "r1", alg: "RS256" }],
    });
    const rsaToken = await new SignJWT({
      iss: ISSUER,
      sub: "user-1",
      aud: RESOURCE,
      scope: "openid",
    })
      .setProtectedHeader({ alg: "RS256", kid: "r1" })
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(rsa.privateKey);

    for (const mode of ["log", "enforce"] as const) {
      const { verifier, userinfo } = verifierFor(mode, undefined, {
        jwks: rsaJwks,
      });
      await expectCode(
        verifier.verify(rsaToken),
        ACCESS_TOKEN_ERROR.invalidToken,
      );
      expect(userinfo.calls).toHaveLength(0);
    }

    const { verifier } = verifierFor("enforce", undefined, {
      jwks: rsaJwks,
      algorithms: ["RS256"],
    });
    expect((await verifier.verify(rsaToken)).claims.sub).toBe("user-1");
  });

  it("refuses a JWT with no expiry", async () => {
    const { verifier } = verifierFor("enforce");
    const noExp = await new SignJWT({
      iss: ISSUER,
      sub: "user-1",
      aud: RESOURCE,
      scope: "openid",
    })
      .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
      .setIssuedAt()
      .sign(privateKey);

    await expectCode(verifier.verify(noExp), ACCESS_TOKEN_ERROR.invalidToken);
  });

  for (const [label, aud] of [
    ["another API's", [OTHER_RESOURCE]],
    ["an MCP server's", [MCP_RESOURCE]],
  ] as const) {
    it(`refuses ${label} JWT in enforce mode and accepts it with one warning in log mode`, async () => {
      const token = await accessToken({ aud: [...aud] });

      const enforced = verifierFor("enforce");
      await expectCode(
        enforced.verifier.verify(token),
        ACCESS_TOKEN_ERROR.invalidAudience,
      );
      expect(enforced.userinfo.calls).toHaveLength(0);

      const logged = verifierFor("log");
      expect((await logged.verifier.verify(token)).claims.sub).toBe("user-1");
      await logged.verifier.verify(token);
      const warnings = logged.log.warn.filter((w) =>
        w.includes("INVALID_TOKEN_AUDIENCE"),
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain(`azp=${CLIENT_ID}`);
    });
  }

  it("accepts in log mode what the old check accepted: no sub, an unusual typ, a subject mismatch", async () => {
    const noSub = await accessToken({ sub: undefined });
    const logoutTyped = await sign(
      { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
      { typ: "logout+jwt" },
    );

    const logged = verifierFor("log");
    expect((await logged.verifier.verify(noSub)).claims.sub).toBe("user-1");
    expect((await logged.verifier.verify(logoutTyped)).claims.sub).toBe(
      "user-1",
    );

    const mismatch = verifierFor("log", () => ok("user-2"));
    expect(
      (await mismatch.verifier.verify(await accessToken())).claims.sub,
    ).toBe("user-2");
    expect(mismatch.log.warn.join(" ")).toContain("SUBJECT_MISMATCH");

    const enforced = verifierFor("enforce", () => ok("user-2"));
    await expectCode(
      enforced.verifier.verify(await accessToken()),
      ACCESS_TOKEN_ERROR.subjectMismatch,
    );
    await expectCode(
      verifierFor("enforce").verifier.verify(logoutTyped),
      ACCESS_TOKEN_ERROR.invalidToken,
    );
  });

  it("warns about a subject mismatch on a JWT log mode accepted the old way", async () => {
    const { verifier, log } = verifierFor("log", () => ok("user-2"));
    await verifier.verify(await accessToken({ aud: OTHER_RESOURCE }));

    expect(log.warn.join(" ")).toContain("INVALID_TOKEN_AUDIENCE");
    expect(log.warn.join(" ")).toContain("SUBJECT_MISMATCH");
  });

  it("caps logged mismatches per reason, so one flooded reason cannot hide another", async () => {
    const { verifier, log } = verifierFor(
      "log",
      (token) => okFrom(`client-${token}`),
      { clientIds: "app-1" },
    );
    for (let i = 0; i < 205; i++) await verifier.verify(`opaque-${i}`);
    await verifier.verify(await accessToken({ aud: [OTHER_RESOURCE] }));

    const mismatches = log.warn.filter((w) =>
      w.includes("INVALID_TOKEN_CLIENT (log mode"),
    );
    const suppressed = log.warn.filter((w) => w.includes("suppressed"));
    expect(mismatches).toHaveLength(200);
    expect(suppressed).toHaveLength(1);
    expect(log.warn.join(" ")).toContain("INVALID_TOKEN_AUDIENCE (log mode");
  });

  it("refuses expired, wrong-issuer and forged JWTs in both modes", async () => {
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
    const wrongIssuer = await accessToken({ iss: "https://evil.example.dev" });
    const other = await generateKeyPair("EdDSA");
    const forged = await sign(
      { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
      { key: other.privateKey },
    );

    for (const mode of ["log", "enforce"] as const) {
      for (const token of [expired, wrongIssuer, forged]) {
        const { verifier, userinfo } = verifierFor(mode);
        await expectCode(
          verifier.verify(token),
          ACCESS_TOKEN_ERROR.invalidToken,
        );
        expect(userinfo.calls).toHaveLength(0);
      }
    }
  });

  it("refuses in both modes when userinfo refuses the token", async () => {
    for (const mode of ["log", "enforce"] as const) {
      const { verifier } = verifierFor(mode, () => ({ status: 401 }));
      await expectCode(
        verifier.verify(await accessToken({ aud: OTHER_RESOURCE })),
        mode === "log"
          ? ACCESS_TOKEN_ERROR.userinfoRejected
          : ACCESS_TOKEN_ERROR.invalidAudience,
      );
    }
  });

  it("treats an audience that normalizes to nothing as refusing every JWT", async () => {
    for (const audience of ["/", [""], "//"]) {
      const { verifier } = verifierFor("enforce", undefined, { audience });
      await expectCode(
        verifier.verify(await accessToken()),
        ACCESS_TOKEN_ERROR.invalidAudience,
      );
    }
  });

  it("refuses every JWT before reading the key set when no audience is set, as before", async () => {
    let keyReads = 0;
    const countingJwks = (async (...args: Parameters<JWTVerifyGetKey>) => {
      keyReads++;
      return jwks(...args);
    }) as JWTVerifyGetKey;
    const downJwks = (async () => {
      keyReads++;
      throw Object.assign(new Error("JWKS timeout"), {
        code: "ERR_JWKS_TIMEOUT",
      });
    }) as unknown as JWTVerifyGetKey;
    const other = await generateKeyPair("EdDSA");
    const forged = await sign(
      { iss: ISSUER, sub: "user-1", aud: RESOURCE, scope: "openid" },
      { key: other.privateKey },
    );

    // Unset audience with the default mode, as existing callers construct it
    for (const keySet of [countingJwks, downJwks]) {
      for (const token of [await accessToken(), forged]) {
        const verifier = createAccessTokenVerifier({
          authBaseUrl: ISSUER,
          jwks: keySet,
          fetch: fakeUserinfo(() => ok()).fetchFn,
        });
        await expectCode(
          verifier.verify(token),
          ACCESS_TOKEN_ERROR.invalidAudience,
        );
      }
    }
    expect(keyReads).toBe(0);

    // `log` mode still checks the signature first
    const { verifier } = verifierFor("log", undefined, {
      audience: [],
      jwks: countingJwks,
    });
    expect((await verifier.verify(await accessToken())).claims.sub).toBe(
      "user-1",
    );
    expect(keyReads).toBe(1);
  });

  it("does not drop another verifier's cached claims when refusing by its own policy", async () => {
    const queryClient = createAuthQueryClient();
    const token = await accessToken();
    const { verifier: apiA } = verifierFor("enforce", undefined, {
      queryClient,
    });
    await apiA.verify(token);

    const { verifier: apiB } = verifierFor("enforce", undefined, {
      queryClient,
      audience: OTHER_RESOURCE,
    });
    await expectCode(apiB.verify(token), ACCESS_TOKEN_ERROR.invalidAudience);

    expect(apiA.getCachedClaims(token)?.sub).toBe("user-1");
  });

  describe("opaque tokens bound to the API's clients", () => {
    it("accepts a token userinfo says was issued to one of the API's clients", async () => {
      const { verifier } = verifierFor("enforce", () => okFrom("app-2"), {
        clientIds: ["app-1", "app-2"],
      });
      expect((await verifier.verify("opaque")).claims.sub).toBe("user-1");
    });

    it("refuses another client's or an unnamed client's token in enforce mode", async () => {
      for (const azp of ["someone-else", undefined]) {
        const { verifier } = verifierFor("enforce", () => okFrom(azp), {
          clientIds: "app-1",
        });
        await expectCode(
          verifier.verify("opaque"),
          ACCESS_TOKEN_ERROR.invalidClient,
        );
      }
    });

    it("accepts it with one warning per client in log mode", async () => {
      const { verifier, log } = verifierFor(
        "log",
        () => okFrom("someone-else"),
        { clientIds: "app-1" },
      );
      await verifier.verify("opaque-1");
      await verifier.verify("opaque-2");

      const warnings = log.warn.filter((w) =>
        w.includes("INVALID_TOKEN_CLIENT"),
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("azp=someone-else");
    });

    it("refuses opaque tokens in enforce mode when no client ids are set, without asking userinfo", async () => {
      const { verifier, userinfo } = verifierFor("enforce", () =>
        okFrom("anyone"),
      );
      await expectCode(
        verifier.verify("opaque"),
        ACCESS_TOKEN_ERROR.invalidClient,
      );
      expect(userinfo.calls).toHaveLength(0);
    });

    it("logs and accepts opaque tokens in log mode when no client ids are set", async () => {
      const { verifier, log } = verifierFor("log", () => okFrom("anyone"));
      expect((await verifier.verify("opaque")).claims.sub).toBe("user-1");
      expect(log.warn.join(" ")).toContain("INVALID_TOKEN_CLIENT (log mode");
      expect(log.warn.join(" ")).toContain("azp=anyone");
    });

    it("accepts opaque tokens from any client when opted in", async () => {
      for (const mode of ["log", "enforce"] as const) {
        const { verifier, log } = verifierFor(mode, () => okFrom("anyone"), {
          opaqueClients: "any",
        });
        expect((await verifier.verify("opaque")).claims.sub).toBe("user-1");
        expect(log.warn).toHaveLength(0);
      }
    });
  });

  describe("signing key outage", () => {
    const failingJwks = (async () => {
      throw Object.assign(new Error("JWKS timeout"), {
        code: "ERR_JWKS_TIMEOUT",
      });
    }) as unknown as JWTVerifyGetKey;

    it("serves a token's last verified claims within the grace window", async () => {
      const queryClient = createAuthQueryClient();
      const token = await accessToken();
      const { verifier } = verifierFor("enforce", undefined, { queryClient });
      await verifier.verify(token);

      const { verifier: duringOutage, log } = verifierFor(
        "enforce",
        undefined,
        { queryClient, jwks: failingJwks },
      );
      const { claims, jwt } = await duringOutage.verify(token);

      expect(claims.sub).toBe("user-1");
      expect(jwt?.sub).toBe("user-1");
      expect(log.warn.join(" ")).toContain("signing keys unavailable");
    });

    it("logs the outage grace once, not on every request", async () => {
      const queryClient = createAuthQueryClient();
      const token = await accessToken();
      const { verifier } = verifierFor("enforce", undefined, { queryClient });
      await verifier.verify(token);

      const { verifier: duringOutage, log } = verifierFor(
        "enforce",
        undefined,
        { queryClient, jwks: failingJwks },
      );
      await duringOutage.verify(token);
      await duringOutage.verify(token);

      expect(
        log.warn.filter((line) => line.includes("signing keys unavailable")),
      ).toHaveLength(1);
    });

    it("refuses a signed-out token during an outage once its claims are stale", async () => {
      const queryClient = createAuthQueryClient();
      const token = await accessToken();
      let signedOut = false;
      const respond = (): Userinfo => (signedOut ? { status: 401 } : ok());
      const { verifier } = verifierFor("enforce", respond, { queryClient });
      await verifier.verify(token);

      // Sign out, and let the cached claims go stale (past the 30 second
      // staleTime, inside the outage grace)
      signedOut = true;
      const key = ["UserInfo", { accessToken: token }];
      queryClient.setQueryData(key, queryClient.getQueryData(key), {
        updatedAt: Date.now() - 60_000,
      });

      const { verifier: duringOutage, userinfo } = verifierFor(
        "enforce",
        respond,
        { queryClient, jwks: failingJwks },
      );
      await expectCode(
        duringOutage.verify(token),
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );
      expect(userinfo.calls).toHaveLength(1);
      expect(queryClient.getQueryData(key)).toBeUndefined();
    });

    it("refuses a token that is not yet valid during an outage", async () => {
      const queryClient = createAuthQueryClient();
      const notYet = await accessToken({
        nbf: Math.floor(Date.now() / 1000) + 600,
      });
      queryClient.setQueryData(["UserInfo", { accessToken: notYet }], {
        sub: "user-1",
      });

      const { verifier } = verifierFor("enforce", undefined, {
        queryClient,
        jwks: failingJwks,
      });
      await expectCode(
        verifier.verify(notYet),
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    });

    it("refuses an expired token during an outage even with cached claims", async () => {
      const queryClient = createAuthQueryClient();
      const expired = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: RESOURCE,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(privateKey);
      queryClient.setQueryData(["UserInfo", { accessToken: expired }], {
        sub: "user-1",
      });

      const { verifier } = verifierFor("enforce", undefined, {
        queryClient,
        jwks: failingJwks,
      });
      await expectCode(
        verifier.verify(expired),
        ACCESS_TOKEN_ERROR.invalidToken,
      );
    });

    it("never serves a token refused for its subject on a later use during an outage", async () => {
      const queryClient = createAuthQueryClient();
      const token = await accessToken();

      const { verifier } = verifierFor("enforce", () => ok("user-2"), {
        queryClient,
      });
      await expectCode(
        verifier.verify(token),
        ACCESS_TOKEN_ERROR.subjectMismatch,
      );

      const { verifier: duringOutage } = verifierFor("enforce", undefined, {
        queryClient,
        jwks: failingJwks,
      });
      await expectCode(
        duringOutage.verify(token),
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    });

    it("does not let a shared cache carry one API's token to another during an outage", async () => {
      const queryClient = createAuthQueryClient();
      const token = await accessToken();
      const { verifier: apiA } = verifierFor("enforce", undefined, {
        queryClient,
      });
      await apiA.verify(token);

      const { verifier: apiB } = verifierFor("enforce", undefined, {
        queryClient,
        jwks: failingJwks,
        audience: OTHER_RESOURCE,
      });
      await expectCode(apiB.verify(token), ACCESS_TOKEN_ERROR.invalidAudience);
    });

    it("reports an outage in enforce mode for a token it never resolved", async () => {
      const { verifier } = verifierFor("enforce", undefined, {
        jwks: failingJwks,
      });
      await expectCode(
        verifier.verify(await accessToken()),
        ACCESS_TOKEN_ERROR.userinfoUnavailable,
      );
    });

    it("leaves a token it never resolved to userinfo in log mode", async () => {
      const { verifier, log, userinfo } = verifierFor("log", undefined, {
        jwks: failingJwks,
      });
      const { claims, jwt } = await verifier.verify(await accessToken());

      expect(claims.sub).toBe("user-1");
      expect(jwt?.sub).toBe("user-1");
      expect(userinfo.calls).toHaveLength(1);
      expect(log.warn.join(" ")).toContain("checked by userinfo alone");
    });

    it("still refuses in log mode during an outage what userinfo or the token's own claims refuse", async () => {
      const { verifier: signedOut } = verifierFor(
        "log",
        () => ({ status: 401 }),
        { jwks: failingJwks },
      );
      await expectCode(
        signedOut.verify(await accessToken()),
        ACCESS_TOKEN_ERROR.userinfoRejected,
      );

      const expired = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: RESOURCE,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(privateKey);
      const { verifier, userinfo } = verifierFor("log", undefined, {
        jwks: failingJwks,
      });
      await expectCode(
        verifier.verify(expired),
        ACCESS_TOKEN_ERROR.invalidToken,
      );
      await expectCode(
        verifier.verify(await accessToken({ iss: "https://evil.example.dev" })),
        ACCESS_TOKEN_ERROR.invalidToken,
      );
      expect(userinfo.calls).toHaveLength(0);
    });

    it("leaves a token whose key is not in the set yet to userinfo in log mode only", async () => {
      const rotated = await generateKeyPair("EdDSA");
      const token = await new SignJWT({
        iss: ISSUER,
        sub: "user-1",
        aud: [RESOURCE],
        azp: CLIENT_ID,
        scope: "openid",
      })
        .setProtectedHeader({ alg: "EdDSA", kid: "k2-new" })
        .setIssuedAt()
        .setExpirationTime("10m")
        .sign(rotated.privateKey);

      const { verifier: enforced } = verifierFor("enforce");
      await expectCode(enforced.verify(token), ACCESS_TOKEN_ERROR.invalidToken);

      const { verifier: logged, userinfo } = verifierFor("log");
      expect((await logged.verify(token)).claims.sub).toBe("user-1");
      expect(userinfo.calls).toHaveLength(1);
    });

    it("refuses a subject mismatch for a token left to userinfo in log mode", async () => {
      const { verifier } = verifierFor("log", () => ok("user-2"), {
        jwks: failingJwks,
      });
      await expectCode(
        verifier.verify(await accessToken()),
        ACCESS_TOKEN_ERROR.subjectMismatch,
      );
    });

    it("still records policy mismatches for a token left to userinfo in log mode", async () => {
      const { verifier, log } = verifierFor("log", undefined, {
        jwks: failingJwks,
      });
      await verifier.verify(await accessToken({ aud: [OTHER_RESOURCE] }));
      expect(log.warn.join(" ")).toContain("INVALID_TOKEN_AUDIENCE (log mode");
      expect(log.warn.join(" ")).toContain(`aud=${OTHER_RESOURCE}`);
    });
  });
});

describe("resolveAccessTokenMode", () => {
  it("reads log and enforce, ignoring case and spaces", () => {
    expect(resolveAccessTokenMode(" Enforce ")).toBe("enforce");
    expect(resolveAccessTokenMode("log")).toBe("log");
  });

  it("falls back to log with a warning when unset or mistyped", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});

    expect(resolveAccessTokenMode(undefined)).toBe("log");
    expect(resolveAccessTokenMode("enforced", "AUTH_MODE")).toBe("log");
    expect(resolveAccessTokenMode("true")).toBe("log");

    expect(warn).toHaveBeenCalledTimes(3);
    expect(String(warn.mock.calls[0]?.[0])).toContain("not set");
    expect(String(warn.mock.calls[1]?.[0])).toContain(
      'AUTH_MODE is "enforced"',
    );
    warn.mockRestore();
  });
});
