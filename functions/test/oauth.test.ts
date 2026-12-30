import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { hashSecret } from "../src/shell/oauth/secrets.js";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Timestamp } from "firebase-admin/firestore";
import { googleIdentity } from "../src/shell/oauth/identity.js";
import { anonymousIdToken, googleIdToken, startHarness, type Harness } from "./harness.js";

let harness: Harness;
let clientId: string;
let otherClientId: string;

beforeAll(async () => {
  harness = await startHarness(true);
});
afterAll(async () => {
  await harness.close();
});
beforeEach(async () => {
  await harness.clearFirestore();
  clientId = await registerClient();
  otherClientId = await registerClient();
});

const REDIRECT_URI = "http://127.0.0.1:7777/callback";

const clientSchema = z.object({ client_id: z.string(), client_secret: z.string().optional() });
const configSchema = z.object({
  pendingId: z.string(),
  callbackUrl: z.url(),
  authEmulatorUrl: z.string(),
});
const tokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  token_type: z.string(),
  expires_in: z.number(),
});
const redirectSchema = z.object({ redirect_to: z.url() });
const errorSchema = z.object({ error: z.string() });

interface Pkce {
  verifier: string;
  challenge: string;
}

function newPkce(): Pkce {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

const url = (path: string): string => new URL(path, harness.baseUrl).href;

async function registerClient(overrides: Record<string, unknown> = {}): Promise<string> {
  const response = await fetch(url("/register"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      client_name: "Test client",
      ...overrides,
    }),
  });
  expect(response.status).toBe(201);
  return clientSchema.parse(await response.json()).client_id;
}

interface Authorization {
  pendingId: string;
  cookie: string;
  response: Response;
  html: string;
}

async function startAuthorization(
  clientId: string,
  pkce: Pkce,
  extra: Record<string, string> = {},
  cookie = "",
): Promise<Authorization> {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    code_challenge: pkce.challenge,
    code_challenge_method: "S256",
    state: "state-1",
    resource: harness.url,
    ...extra,
  });
  const response = await fetch(`${url("/authorize")}?${query.toString()}`, {
    headers: cookie === "" ? {} : { cookie },
  });
  const html = await response.text();
  const config = /<script type="application\/json" id="config">(.*?)<\/script>/s.exec(html)?.[1];
  return {
    pendingId: config === undefined ? "" : configSchema.parse(JSON.parse(config)).pendingId,
    cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
    response,
    html,
  };
}

function callback(pendingId: string, idToken: string, cookie: string): Promise<Response> {
  return fetch(url("/login/callback"), {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie === "" ? {} : { cookie }) },
    body: JSON.stringify({ pendingId, idToken }),
  });
}

/** Runs the authorize page and the callback as a signed-in Google user; returns the authorization code. */
async function authorizeAs(clientId: string, pkce: Pkce, sub = "alice-google"): Promise<string> {
  const authorization = await startAuthorization(clientId, pkce);
  const response = await callback(
    authorization.pendingId,
    await googleIdToken(sub),
    authorization.cookie,
  );
  expect(response.status).toBe(200);
  const redirect = new URL(redirectSchema.parse(await response.json()).redirect_to);
  expect(redirect.origin + redirect.pathname).toBe(REDIRECT_URI);
  expect(redirect.searchParams.get("state")).toBe("state-1");
  const code = redirect.searchParams.get("code");
  expect(code).not.toBeNull();
  return code ?? "";
}

function token(clientId: string, params: Record<string, string>): Promise<Response> {
  return fetch(url("/token"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, ...params }),
  });
}

const codeGrant = (
  code: string,
  verifier: string,
  extra: Record<string, string> = {},
): Record<string, string> => ({
  grant_type: "authorization_code",
  code,
  code_verifier: verifier,
  redirect_uri: REDIRECT_URI,
  ...extra,
});

async function errorCode(response: Response): Promise<string> {
  return errorSchema.parse(await response.json()).error;
}

async function obtainTokens(clientId: string, sub?: string): Promise<z.infer<typeof tokensSchema>> {
  const pkce = newPkce();
  const code = await authorizeAs(clientId, pkce, sub);
  const response = await token(clientId, codeGrant(code, pkce.verifier));
  expect(response.status).toBe(200);
  return tokensSchema.parse(await response.json());
}

async function mcpStatus(accessToken: string): Promise<number> {
  const response = await fetch(harness.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  return response.status;
}

/** Moves the expiry of every document of a collection into the past. */
async function expireAll(collection: string): Promise<void> {
  const snapshot = await harness.firestore.collection(collection).get();
  expect(snapshot.empty).toBe(false);
  await Promise.all(snapshot.docs.map((doc) => doc.ref.update({ expiresAt: new Date(1000) })));
}

describe("metadata", () => {
  it("serves the authorization server metadata", async () => {
    const response = await fetch(url("/.well-known/oauth-authorization-server"));
    expect(response.status).toBe(200);
    const metadata = z
      .object({
        issuer: z.string(),
        authorization_endpoint: z.string(),
        token_endpoint: z.string(),
        registration_endpoint: z.string(),
        code_challenge_methods_supported: z.array(z.string()),
        grant_types_supported: z.array(z.string()),
        token_endpoint_auth_methods_supported: z.array(z.string()),
        authorization_response_iss_parameter_supported: z.boolean(),
      })
      .parse(await response.json());
    expect(metadata.issuer).toBe(url("/"));
    expect(metadata.authorization_endpoint).toBe(url("/authorize"));
    expect(metadata.token_endpoint).toBe(url("/token"));
    expect(metadata.registration_endpoint).toBe(url("/register"));
    expect(metadata.code_challenge_methods_supported).toEqual(["S256"]);
    expect(metadata.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);
    expect(metadata.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(metadata.authorization_response_iss_parameter_supported).toBe(true);
  });

  it("serves the protected resource metadata at the /mcp-suffixed path only", async () => {
    const response = await fetch(url("/.well-known/oauth-protected-resource/mcp"));
    expect(response.status).toBe(200);
    const metadata = z
      .object({ resource: z.string(), authorization_servers: z.array(z.string()) })
      .parse(await response.json());
    expect(metadata.resource).toBe(harness.url);
    expect(metadata.authorization_servers).toEqual([url("/")]);
    expect((await fetch(url("/.well-known/oauth-protected-resource"))).status).toBe(404);
  });
});

describe("dynamic client registration", () => {
  it("registers a public client without a secret and stores it", async () => {
    expect((await harness.firestore.collection("oauth_clients").doc(clientId).get()).exists).toBe(
      true,
    );
  });

  it("rejects a client that asks for client authentication", async () => {
    const response = await fetch(url("/register"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        redirect_uris: [REDIRECT_URI],
        token_endpoint_auth_method: "client_secret_post",
      }),
    });
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("invalid_client_metadata");
  });

  it("rejects metadata without redirect URIs", async () => {
    const response = await fetch(url("/register"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token_endpoint_auth_method: "none" }),
    });
    expect(response.status).toBe(400);
  });

  it("treats an omitted authentication method as a public client and stores it as none", async () => {
    const response = await fetch(url("/register"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: [REDIRECT_URI] }),
    });
    expect(response.status).toBe(201);
    const registered = z
      .object({
        client_id: z.string(),
        token_endpoint_auth_method: z.string(),
        client_secret: z.string().optional(),
      })
      .parse(await response.json());
    expect(registered.token_endpoint_auth_method).toBe("none");
    expect(registered.client_secret).toBeUndefined();
    const stored = (
      await harness.firestore.collection("oauth_clients").doc(registered.client_id).get()
    ).data();
    expect(stored?.["token_endpoint_auth_method"]).toBe("none");
    expect(stored?.["client_secret"]).toBeUndefined();
  });

  it.each(["http://evil.example/callback", "someapp://oauth/callback"])(
    "rejects the redirect URI %s, neither https nor http on a loopback host",
    async (uri) => {
      const response = await fetch(url("/register"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          redirect_uris: [uri],
          token_endpoint_auth_method: "none",
        }),
      });
      expect(response.status).toBe(400);
      expect(await errorCode(response)).toBe("invalid_client_metadata");
    },
  );
});

describe("authorization page", () => {
  it("serves the login page, escaping the client name, and binds it to the browser with a cookie", async () => {
    const hostileClientId = await registerClient({ client_name: '<script>alert("x")</script>' });
    const authorization = await startAuthorization(hostileClientId, newPkce());
    expect(authorization.response.status).toBe(200);
    expect(authorization.response.headers.get("content-type")).toContain("text/html");
    expect(authorization.response.headers.get("content-security-policy")).toContain(
      "script-src 'nonce-",
    );
    const headers = authorization.response.headers;
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    const csp = headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'nonce-");
    expect(csp).toContain("frame-src https://demo-taleweaver-api.firebaseapp.com");
    expect(csp).toContain(`http://${process.env["FIREBASE_AUTH_EMULATOR_HOST"] ?? ""}`);
    expect(csp).not.toMatch(/connect-src[^;]*\shttps:(\s|;|$)/);
    const cookie = headers.get("set-cookie") ?? "";
    for (const attribute of [
      "HttpOnly",
      "SameSite=Strict",
      "Path=/login/callback",
      "Max-Age=600",
    ]) {
      expect(cookie).toContain(attribute);
    }
    expect(cookie).not.toContain("Secure");
    expect(authorization.html).toContain("not verified");
    expect(authorization.html).toContain("<strong>127.0.0.1:7777</strong>");
    expect(authorization.html).toContain("an app on this computer");
    expect(authorization.html).not.toContain('<script>alert("x")</script>');
    expect(authorization.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(authorization.html).toContain("https://www.gstatic.com/firebasejs/");
    expect(authorization.pendingId.length).toBeGreaterThanOrEqual(43);
    const stored = await harness.firestore.collection("oauth_pending").get();
    expect(stored.docs.map((doc) => doc.id)).toEqual([hashSecret(authorization.pendingId)]);
  });

  it("does not warn about this computer when the redirect goes to a website", async () => {
    const redirectUri = "https://client.example/callback";
    const websiteClientId = await registerClient({ redirect_uris: [redirectUri] });
    const authorization = await startAuthorization(websiteClientId, newPkce(), {
      redirect_uri: redirectUri,
    });
    expect(authorization.html).toContain("<strong>client.example</strong>");
    expect(authorization.html).not.toContain("an app on this computer");
  });

  it("accepts a resource with a trailing slash", async () => {
    const authorization = await startAuthorization(clientId, newPkce(), {
      resource: `${harness.url}/`,
    });
    expect(authorization.response.status).toBe(200);
  });

  it("answers 400 for an unregistered redirect_uri without redirecting", async () => {
    const authorization = await startAuthorization(clientId, newPkce(), {
      redirect_uri: "http://127.0.0.1:7777/other",
    });
    expect(authorization.response.status).toBe(400);
  });

  it("redirects an invalid_target error for a resource that is not the MCP endpoint", async () => {
    const response = await fetch(
      `${url("/authorize")}?${new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        code_challenge: newPkce().challenge,
        code_challenge_method: "S256",
        state: "s",
        resource: "https://elsewhere.example/mcp",
      }).toString()}`,
      { redirect: "manual" },
    );
    expect(response.status).toBe(302);
    const { searchParams } = new URL(response.headers.get("location") ?? "");
    expect(searchParams.get("error")).toBe("invalid_target");
    expect(searchParams.get("iss")).toBe(`${harness.baseUrl}/`);
  });

  it("redirects an invalid_request error for a plain (non-S256) PKCE method", async () => {
    const response = await fetch(
      `${url("/authorize")}?${new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        code_challenge: "abc",
        code_challenge_method: "plain",
      }).toString()}`,
      { redirect: "manual" },
    );
    expect(response.status).toBe(302);
    const { searchParams } = new URL(response.headers.get("location") ?? "");
    expect(searchParams.get("error")).toBe("invalid_request");
    expect(searchParams.get("iss")).toBe(`${harness.baseUrl}/`);
  });
});

describe("login callback", () => {
  it("rejects an anonymous Firebase user and keeps the request usable for a Google sign-in", async () => {
    const authorization = await startAuthorization(clientId, newPkce());
    const anonymous = await callback(
      authorization.pendingId,
      await anonymousIdToken(),
      authorization.cookie,
    );
    expect(anonymous.status).toBe(403);
    expect((await harness.firestore.collection("oauth_codes").get()).empty).toBe(true);
    const google = await callback(
      authorization.pendingId,
      await googleIdToken("bob-google"),
      authorization.cookie,
    );
    expect(google.status).toBe(200);
  });

  it("rejects an invalid ID token", async () => {
    const authorization = await startAuthorization(clientId, newPkce());
    expect(
      (await callback(authorization.pendingId, "not-a-token", authorization.cookie)).status,
    ).toBe(403);
  });

  it("rejects a replayed pending request", async () => {
    const authorization = await startAuthorization(clientId, newPkce());
    const idToken = await googleIdToken("alice-google");
    expect((await callback(authorization.pendingId, idToken, authorization.cookie)).status).toBe(
      200,
    );
    expect((await callback(authorization.pendingId, idToken, authorization.cookie)).status).toBe(
      400,
    );
  });

  it("rejects a callback without the cookie of the browser that started the request, without consuming it", async () => {
    const authorization = await startAuthorization(clientId, newPkce());
    const idToken = await googleIdToken("alice-google");
    expect((await callback(authorization.pendingId, idToken, "")).status).toBe(400);
    expect((await callback(authorization.pendingId, idToken, "__session=wrong")).status).toBe(400);
    expect((await callback(authorization.pendingId, idToken, authorization.cookie)).status).toBe(
      200,
    );
  });

  it("keeps two authorizations started in one browser completable", async () => {
    const first = await startAuthorization(clientId, newPkce());
    const second = await startAuthorization(clientId, newPkce(), {}, first.cookie);
    expect(second.cookie).toBe(first.cookie);
    const idToken = await googleIdToken("alice-google");
    expect((await callback(first.pendingId, idToken, first.cookie)).status).toBe(200);
    expect((await callback(second.pendingId, idToken, first.cookie)).status).toBe(200);
  });

  it("redirects with code, state and iss, clears the cookie and is not cacheable", async () => {
    const authorization = await startAuthorization(clientId, newPkce());
    const response = await callback(
      authorization.pendingId,
      await googleIdToken("alice-google"),
      authorization.cookie,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toMatch(/^__session=;/);
    const redirect = new URL(redirectSchema.parse(await response.json()).redirect_to);
    expect(redirect.searchParams.get("iss")).toBe(url("/"));
    expect(redirect.searchParams.get("state")).toBe("state-1");
  });

  it("stores expiry as a Firestore Timestamp", async () => {
    await startAuthorization(clientId, newPkce());
    const [pending] = (await harness.firestore.collection("oauth_pending").get()).docs;
    expect(pending?.data()["expiresAt"]).toBeInstanceOf(Timestamp);
  });

  it("rejects an unknown or expired pending request and a malformed body", async () => {
    const idToken = await googleIdToken("alice-google");
    expect((await callback("unknown", idToken, "__session=x")).status).toBe(400);
    const authorization = await startAuthorization(clientId, newPkce());
    await expireAll("oauth_pending");
    expect((await callback(authorization.pendingId, idToken, authorization.cookie)).status).toBe(
      400,
    );
    const malformed = await fetch(url("/login/callback"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    expect(malformed.status).toBe(400);
  });
});

describe("token endpoint", () => {
  it("runs the whole flow: authorize, exchange with PKCE, call a tool, rotate the refresh token", async () => {
    const tokens = await obtainTokens(clientId);
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBe(3600);
    expect(Buffer.from(tokens.access_token, "base64url").length).toBeGreaterThanOrEqual(32);

    const stored = await harness.firestore.collection("oauth_tokens").get();
    expect(stored.docs.map((doc) => doc.id).sort()).toEqual(
      [hashSecret(tokens.access_token), hashSecret(tokens.refresh_token)].sort(),
    );
    expect(JSON.stringify(stored.docs.map((doc) => doc.data()))).not.toContain(tokens.access_token);

    const session = await harness.connect(tokens.access_token);
    expect((await session.call("list_campaigns", {})).text).toContain("No campaigns yet");
    await session.close();

    const refreshed = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(refreshed.status).toBe(200);
    const rotated = tokensSchema.parse(await refreshed.json());
    expect(rotated.refresh_token).not.toBe(tokens.refresh_token);
    expect(await mcpStatus(rotated.access_token)).toBe(200);

    const reused = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(reused.status).toBe(400);
    expect(await errorCode(reused)).toBe("invalid_grant");
  });

  it("isolates the data of two Google users", async () => {
    const alice = await harness.connect(
      (await obtainTokens(clientId, "alice-google")).access_token,
    );
    const bob = await harness.connect((await obtainTokens(clientId, "bob-google")).access_token);
    await alice.call("create_campaign", { pack_id: "aethermoor", name: "Alice's game" });
    expect((await bob.call("list_campaigns", {})).text).toContain("No campaigns yet");
    expect((await alice.call("list_campaigns", {})).text).toContain("Alice's game");
    await alice.close();
    await bob.close();
  });

  it("rejects a wrong code_verifier", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    const response = await token(clientId, codeGrant(code, newPkce().verifier));
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("invalid_grant");
  });

  it("rejects a reused authorization code", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    expect((await token(clientId, codeGrant(code, pkce.verifier))).status).toBe(200);
    const again = await token(clientId, codeGrant(code, pkce.verifier));
    expect(again.status).toBe(400);
    expect(await errorCode(again)).toBe("invalid_grant");
  });

  it("rejects a different redirect_uri without consuming the code", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    const wrong = await token(
      clientId,
      codeGrant(code, pkce.verifier, { redirect_uri: "http://127.0.0.1:7777/other" }),
    );
    expect(wrong.status).toBe(400);
    expect(await errorCode(wrong)).toBe("invalid_grant");
    expect((await token(clientId, codeGrant(code, pkce.verifier))).status).toBe(200);
  });

  it("accepts a loopback redirect URI on another port", async () => {
    const redirectUri = "http://127.0.0.1:9999/callback";
    const pkce = newPkce();
    const authorization = await startAuthorization(clientId, pkce, { redirect_uri: redirectUri });
    const response = await callback(
      authorization.pendingId,
      await googleIdToken("alice-google"),
      authorization.cookie,
    );
    const code =
      new URL(redirectSchema.parse(await response.json()).redirect_to).searchParams.get("code") ??
      "";
    expect(
      (await token(clientId, codeGrant(code, pkce.verifier, { redirect_uri: redirectUri }))).status,
    ).toBe(200);
  });

  it("lets exactly one of two parallel exchanges of a code win", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    const responses = await Promise.all([
      token(clientId, codeGrant(code, pkce.verifier)),
      token(clientId, codeGrant(code, pkce.verifier)),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
  });

  it("revokes every token of the family when a code is reused", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    const tokens = tokensSchema.parse(
      await (await token(clientId, codeGrant(code, pkce.verifier))).json(),
    );
    expect(await mcpStatus(tokens.access_token)).toBe(200);
    expect((await token(clientId, codeGrant(code, pkce.verifier))).status).toBe(400);
    expect(await mcpStatus(tokens.access_token)).toBe(401);
    const refresh = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(refresh.status).toBe(400);
  });

  it("revokes every token of the family when a used refresh token is presented again", async () => {
    const tokens = await obtainTokens(clientId);
    const rotated = tokensSchema.parse(
      await (
        await token(clientId, { grant_type: "refresh_token", refresh_token: tokens.refresh_token })
      ).json(),
    );
    expect(await mcpStatus(rotated.access_token)).toBe(200);
    const reused = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(reused.status).toBe(400);
    expect(await mcpStatus(rotated.access_token)).toBe(401);
    const next = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: rotated.refresh_token,
    });
    expect(next.status).toBe(400);
  });

  it("keeps the refresh expiry fixed through rotation", async () => {
    const tokens = await obtainTokens(clientId);
    const before = (
      await harness.firestore.collection("oauth_tokens").doc(hashSecret(tokens.refresh_token)).get()
    ).data();
    const rotated = tokensSchema.parse(
      await (
        await token(clientId, { grant_type: "refresh_token", refresh_token: tokens.refresh_token })
      ).json(),
    );
    const after = (
      await harness.firestore
        .collection("oauth_tokens")
        .doc(hashSecret(rotated.refresh_token))
        .get()
    ).data();
    expect(after?.["expiresAt"]).toEqual(before?.["expiresAt"]);
  });

  it("rejects a refresh by another client without spending the token", async () => {
    const tokens = await obtainTokens(clientId);
    const stolen = await token(otherClientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(stolen.status).toBe(400);
    const own = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(own.status).toBe(200);
  });

  it("rejects an expired refresh token", async () => {
    const tokens = await obtainTokens(clientId);
    await harness.firestore
      .collection("oauth_tokens")
      .doc(hashSecret(tokens.refresh_token))
      .update({ expiresAt: new Date(1000) });
    const response = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(response.status).toBe(400);
  });

  it("narrows the scope of the new access token only, and refuses a wider scope", async () => {
    const pkce = newPkce();
    const authorization = await startAuthorization(clientId, pkce, { scope: "read write" });
    const response = await callback(
      authorization.pendingId,
      await googleIdToken("alice-google"),
      authorization.cookie,
    );
    const code =
      new URL(redirectSchema.parse(await response.json()).redirect_to).searchParams.get("code") ??
      "";
    const tokens = tokensSchema.parse(
      await (await token(clientId, codeGrant(code, pkce.verifier))).json(),
    );

    const wider = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      scope: "read admin",
    });
    expect(wider.status).toBe(400);
    expect(await errorCode(wider)).toBe("invalid_scope");

    const narrowed = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      scope: "read",
    });
    const rotated = tokensSchema.parse(await narrowed.json());
    const tokenDoc = async (secret: string) =>
      (await harness.firestore.collection("oauth_tokens").doc(hashSecret(secret)).get()).data();
    expect((await tokenDoc(rotated.access_token))?.["scopes"]).toEqual(["read"]);
    expect((await tokenDoc(rotated.refresh_token))?.["scopes"]).toEqual(["read", "write"]);
  });

  it("rejects a refresh for a disabled user", async () => {
    const tokens = await obtainTokens(clientId, "disabled-google");
    const user = await harness.auth.getUserByEmail("disabled-google@example.com");
    await harness.auth.updateUser(user.uid, { disabled: true });
    const response = await token(clientId, {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    expect(response.status).toBe(400);
  });

  it("rejects an expired code and a code presented by another client", async () => {
    const pkce = newPkce();
    const code = await authorizeAs(clientId, pkce);
    expect((await token(otherClientId, codeGrant(code, pkce.verifier))).status).toBe(400);
    await expireAll("oauth_codes");
    expect((await token(clientId, codeGrant(code, pkce.verifier))).status).toBe(400);
  });

  it("rejects an unknown refresh token and an access token used as a refresh token", async () => {
    const tokens = await obtainTokens(clientId);
    for (const refresh_token of ["nope", tokens.access_token]) {
      const response = await token(clientId, { grant_type: "refresh_token", refresh_token });
      expect(response.status).toBe(400);
    }
  });
});

describe("access token verification", () => {
  it("answers 401 for an expired access token", async () => {
    const tokens = await obtainTokens(clientId);
    expect(await mcpStatus(tokens.access_token)).toBe(200);
    await harness.firestore
      .collection("oauth_tokens")
      .doc(hashSecret(tokens.access_token))
      .update({ expiresAt: new Date(1000) });
    expect(await mcpStatus(tokens.access_token)).toBe(401);
  });

  it("answers 401 for a deleted token", async () => {
    const tokens = await obtainTokens(clientId);
    await harness.firestore
      .collection("oauth_tokens")
      .doc(hashSecret(tokens.access_token))
      .delete();
    expect(await mcpStatus(tokens.access_token)).toBe(401);
  });

  it("answers 401 for a refresh token and for an unknown token", async () => {
    const tokens = await obtainTokens(clientId);
    expect(await mcpStatus(tokens.refresh_token)).toBe(401);
    expect(await mcpStatus("unknown")).toBe(401);
  });

  it("answers 401 for a token issued for another resource", async () => {
    const tokens = await obtainTokens(clientId);
    await harness.firestore
      .collection("oauth_tokens")
      .doc(hashSecret(tokens.access_token))
      .update({ resource: "https://elsewhere.example/mcp" });
    expect(await mcpStatus(tokens.access_token)).toBe(401);
  });
});

describe("Google identity", () => {
  const auth = getAuth(initializeApp({ projectId: "demo-taleweaver-api" }, "identity-test"));

  it("accepts a recent sign-in and rejects one older than five minutes", async () => {
    const token = await googleIdToken("stale-user");
    expect(await googleIdentity(auth).verifyIdToken(token)).not.toBeNull();
    expect(
      await googleIdentity(auth, () => Date.now() + 6 * 60_000).verifyIdToken(token),
    ).toBeNull();
  });
});
