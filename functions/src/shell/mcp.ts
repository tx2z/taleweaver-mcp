import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { defineString } from "firebase-functions/params";
import type { Express } from "express";
import { createApp } from "./app.js";
import { firebaseSessions } from "./api/sessions.js";
import { loadContent } from "./content.js";
import { googleIdentity } from "./oauth/identity.js";
import { FirebaseOAuthProvider } from "./oauth/provider.js";
import { parseIssuerUrl } from "./oauth/resource.js";
import { cryptoRng } from "./rng.js";

const authEmulatorHost = process.env["FIREBASE_AUTH_EMULATOR_HOST"];
if (authEmulatorHost !== undefined && process.env["FUNCTIONS_EMULATOR"] !== "true") {
  throw new Error(
    "FIREBASE_AUTH_EMULATOR_HOST is set outside the Functions emulator: refusing to start.",
  );
}

const publicBaseUrl = defineString("PUBLIC_BASE_URL", {
  description:
    "Public origin of this server, the OAuth issuer (no path), e.g. https://example.web.app",
});
const firebaseApiKey = defineString("WEB_API_KEY", {
  description: "Public API key of the Firebase web app.",
});
const firebaseAuthDomain = defineString("WEB_AUTH_DOMAIN", {
  description: "Auth domain of the Firebase web app.",
});

const firebaseApp = initializeApp();
const firestore = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);

let app: Express | undefined;

/** Builds the app on the first request: parameter values are not available while the functions are being deployed. */
function getApp(): Express {
  if (app === undefined) {
    const issuerUrl = parseIssuerUrl(publicBaseUrl.value());
    const clock = () => new Date();
    const oauth = new FirebaseOAuthProvider({
      firestore,
      clock,
      issuerUrl,
      identity: googleIdentity(auth),
      firebase: { apiKey: firebaseApiKey.value(), authDomain: firebaseAuthDomain.value() },
      authEmulatorUrl: authEmulatorHost === undefined ? undefined : `http://${authEmulatorHost}`,
    });
    app = createApp({
      oauth,
      tokenVerifier: oauth,
      issuerUrl,
      sessions: firebaseSessions(auth),
      firestore,
      rng: cryptoRng,
      clock,
      content: loadContent(),
      rateLimits: true,
    });
  }
  return app;
}

/** The HTTP function that serves the MCP endpoint, the OAuth endpoints and the REST API. */
export const createMcpFunction = () =>
  onRequest(
    {
      invoker: "public",
      ingressSettings: "ALLOW_ALL",
      memory: "256MiB",
      cpu: 1,
      concurrency: 80,
    },
    (req, res) => {
      getApp()(req, res);
    },
  );
