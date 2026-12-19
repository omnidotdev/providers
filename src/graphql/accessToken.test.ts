import { beforeAll, describe, expect, it } from "bun:test";

import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";

import { ACCESS_TOKEN_ERROR, createAccessTokenVerifier } from "./accessToken";
import { AuthenticationError, createAuthQueryClient } from "./authentication";

import type { JWTPayload, JWTVerifyGetKey } from "jose";

const ISSUER = "https://identity.example.dev";
const RESOURCE = "https://api.example.dev";
const CLIENT_ID = "example-app-client";

let privateKey: CryptoKey;
let jwks: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  jwks = createLocalJWKSet({ keys: [jwk] });
});

/** Sign a token the way Gatekeeper does */
const sign = async (
  payload: JWTPayload,
  header: { typ?: string; key?: CryptoKey } = {},
): Promise<string> =>
  new SignJWT(payload)
    .setProtectedHeader({
      alg: "RS256",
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
    const other = await generateKeyPair("RS256");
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
      jwks,
      fetch: fakeUserinfo(() => ({ status: 503 })).fetchFn,
    });

    await expectCode(
      verifier.verify("new-token"),
      ACCESS_TOKEN_ERROR.userinfoUnavailable,
    );
  });
});
