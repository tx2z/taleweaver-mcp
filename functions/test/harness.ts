import { InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { createServer, type Server } from "node:http";
import type { OAuthTokenVerifier } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Rng } from "@taleweaver/core";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { createApp, type AppDeps } from "../src/shell/app.js";
import { firebaseSessions } from "../src/shell/api/sessions.js";
import { loadContent, type Content } from "../src/shell/content.js";
import { googleIdentity } from "../src/shell/oauth/identity.js";
import { FirebaseOAuthProvider } from "../src/shell/oauth/provider.js";
import { mcpResourceUrl } from "../src/shell/oauth/resource.js";

const toolResultSchema = z.object({
  content: z.array(z.object({ type: z.literal("text"), text: z.string() })),
  isError: z.boolean().optional(),
});

const PROJECT_ID = "demo-taleweaver-api";

const idTokenSchema = z.object({ idToken: z.string() });

async function identityToolkit(path: string, body: unknown): Promise<string> {
  const emulator = `http://${process.env["FIREBASE_AUTH_EMULATOR_HOST"] ?? ""}/identitytoolkit.googleapis.com/v1`;
  const response = await fetch(`${emulator}/${path}?key=demo-key`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`The Auth emulator rejected ${path}: ${String(response.status)}`);
  }
  return idTokenSchema.parse(await response.json()).idToken;
}

/** A Firebase ID token of a user who signed in with a fake Google credential in the Auth emulator. */
export function googleIdToken(sub: string): Promise<string> {
  const credential = JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true });
  return identityToolkit("accounts:signInWithIdp", {
    postBody: `id_token=${encodeURIComponent(credential)}&providerId=google.com`,
    requestUri: "http://localhost",
    returnIdpCredential: true,
    returnSecureToken: true,
  });
}

/** A Firebase ID token of a new user who signed up with an email and password (a provider the API does not accept). */
export const passwordIdToken = (): Promise<string> =>
  identityToolkit("accounts:signUp", {
    email: `${String(Math.random())}@example.com`,
    password: "secret-password",
    returnSecureToken: true,
  });

/** A Firebase ID token of a new anonymous user of the Auth emulator. */
export const anonymousIdToken = (): Promise<string> =>
  identityToolkit("accounts:signUp", { returnSecureToken: true });

const tokens: Readonly<Record<string, string>> = { "token-alice": "alice", "token-bob": "bob" };

/** Stands in for the OAuth provider in tool tests: fixed tokens map to users, anything else is unknown. */
function testTokenVerifier(resource: URL): OAuthTokenVerifier {
  return {
    verifyAccessToken(token) {
      if (token === "token-boom") {
        return Promise.reject(new Error("verifier exploded"));
      }
      const uid = tokens[token];
      if (uid === undefined) {
        return Promise.reject(new InvalidTokenError("unknown token"));
      }
      return Promise.resolve({
        token,
        clientId: "test-client",
        scopes: [],
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
        resource,
        extra: { uid },
      });
    },
  };
}

/** Dice that return the scripted values in order; every roll in a test must be scripted. */
export class ScriptedRng implements Rng {
  private queue: number[] = [];

  script(...values: number[]): void {
    this.queue = values;
  }

  int(min: number, max: number): number {
    const value = this.queue.shift();
    if (value === undefined) {
      throw new Error("ScriptedRng: a roll happened that the test did not script");
    }
    if (value < min || value > max) {
      throw new Error(`ScriptedRng: ${String(value)} is outside ${String(min)}..${String(max)}`);
    }
    return value;
  }
}

export interface ToolResult {
  text: string;
  isError: boolean;
}

export interface Harness {
  /** Origin of the test server; the OAuth issuer. */
  baseUrl: string;
  /** The MCP endpoint. */
  url: string;
  provider: FirebaseOAuthProvider;
  auth: Auth;
  firestore: Firestore;
  rng: ScriptedRng;
  content: Content;
  connect(token: string): Promise<McpSession>;
  clearFirestore(): Promise<void>;
  close(): Promise<void>;
}

export interface McpSession {
  client: Client;
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  close(): Promise<void>;
}

const content = loadContent();

/**
 * Starts the app on a random port. By default MCP requests are authenticated with the fixed test tokens; with
 * `realTokens` they go through the real OAuth provider (which always uses the real clock, like the Bearer middleware).
 * The rate limits are off unless `rateLimits` is true.
 */
export async function startHarness(realTokens = false, rateLimits = false): Promise<Harness> {
  const emulatorHost = process.env["FIRESTORE_EMULATOR_HOST"];
  const authEmulatorHost = process.env["FIREBASE_AUTH_EMULATOR_HOST"];
  if (emulatorHost === undefined || authEmulatorHost === undefined) {
    throw new Error(
      "The emulator hosts are not set: run the tests with `pnpm test` (it starts the emulators).",
    );
  }
  const app: App = initializeApp(
    { projectId: PROJECT_ID },
    `test-${String(Date.now())}-${String(Math.random())}`,
  );
  const firestore = getFirestore(app);
  const rng = new ScriptedRng();
  let tick = 0;
  const clock: AppDeps["clock"] = () => new Date(Date.UTC(2026, 11, 13, 10, 0, tick++));
  const server: Server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The test server has no TCP address");
  }
  const issuerUrl = new URL(`http://127.0.0.1:${String(address.port)}`);
  const resourceUrl = mcpResourceUrl(issuerUrl);
  const auth = getAuth(app);
  const provider = new FirebaseOAuthProvider({
    firestore,
    clock: () => new Date(),
    issuerUrl,
    identity: googleIdentity(auth),
    firebase: { apiKey: "demo-key", authDomain: `${PROJECT_ID}.firebaseapp.com` },
    authEmulatorUrl: `http://${authEmulatorHost}`,
  });
  server.on(
    "request",
    createApp({
      oauth: provider,
      tokenVerifier: realTokens ? provider : testTokenVerifier(resourceUrl),
      issuerUrl,
      sessions: firebaseSessions(auth),
      firestore,
      rng,
      clock,
      content,
      rateLimits,
    }),
  );
  const url = resourceUrl.href;

  return {
    baseUrl: issuerUrl.origin,
    url,
    provider,
    auth,
    firestore,
    rng,
    content,
    async connect(token) {
      const client = new Client({ name: "test-client", version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(url), {
          requestInit: { headers: { authorization: `Bearer ${token}` } },
        }),
      );
      return {
        client,
        async call(name, args) {
          const result = await client.callTool({ name, arguments: args });
          const parsed = toolResultSchema.parse(result);
          return {
            text: parsed.content.map((part) => part.text).join("\n"),
            isError: parsed.isError === true,
          };
        },
        close: () => client.close(),
      };
    },
    async clearFirestore() {
      const response = await fetch(
        `http://${emulatorHost}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        throw new Error(`Clearing the Firestore emulator failed: ${String(response.status)}`);
      }
    },
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
        server.closeAllConnections();
      });
      await deleteApp(app);
    },
  };
}

/** The id in the first `(id <id>,` or `id <id>)` of a tool reply, e.g. a created campaign or a character sheet. */
export function idFrom(text: string): string {
  const id = /\bid ([A-Za-z0-9_-]+)[,)]/.exec(text)?.[1];
  if (id === undefined) {
    throw new Error(`No id in: ${text}`);
  }
  return id;
}
