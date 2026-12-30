const FIREBASE_JS_VERSION = "11.10.0";
const FIREBASE_CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_JS_VERSION}`;

/** Public Firebase web app settings the browser needs to sign in; none of these values is a secret. */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
}

export interface LoginPageInput {
  pendingId: string;
  /** Name the client declared at registration; it is not verified. */
  clientName: string;
  /** Host the user is sent back to after signing in. */
  redirectHost: string;
  /** Whether that host is the user's own computer, where any local app could be listening. */
  redirectIsLoopback: boolean;
  callbackUrl: string;
  firebase: FirebaseWebConfig;
  /** Base URL of the Auth emulator, set only in local development and tests. */
  authEmulatorUrl: string | undefined;
  /** Per-response nonce that allows the inline script and style under the page's CSP. */
  cspNonce: string;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

/** JSON that is safe inside a `<script>` element: no character can close the element or start a comment. */
const jsonForScript = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** The Content-Security-Policy of the login page: its own nonce-marked code, the pinned Firebase SDK and Google sign-in. */
export const loginPageCsp = (
  cspNonce: string,
  authDomain: string,
  authEmulatorOrigin: string | undefined,
): string => {
  const emulator = authEmulatorOrigin === undefined ? [] : [authEmulatorOrigin];
  return [
    "default-src 'none'",
    `script-src 'nonce-${cspNonce}' ${FIREBASE_CDN}/ https://apis.google.com`,
    `style-src 'nonce-${cspNonce}'`,
    "style-src-attr 'unsafe-inline'",
    [
      "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      ...emulator,
    ].join(" "),
    [`frame-src https://${authDomain}`, ...emulator].join(" "),
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join("; ");
};

const pageScript = `
import { initializeApp } from "${FIREBASE_CDN}/firebase-app.js"
import {
  browserPopupRedirectResolver,
  connectAuthEmulator,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
} from "${FIREBASE_CDN}/firebase-auth.js"

const config = JSON.parse(document.getElementById("config").textContent)
const button = document.getElementById("sign-in")
const status = document.getElementById("status")
const auth = initializeAuth(initializeApp(config.firebase), {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
})
if (config.authEmulatorUrl) {
  connectAuthEmulator(auth, config.authEmulatorUrl, { disableWarnings: true })
}

button.addEventListener("click", async () => {
  button.disabled = true
  status.textContent = ""
  try {
    const credential = await signInWithPopup(auth, new GoogleAuthProvider())
    const idToken = await credential.user.getIdToken()
    const response = await fetch(config.callbackUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pendingId: config.pendingId, idToken }),
    })
    const isJson = (response.headers.get("content-type") ?? "").includes("application/json")
    const result = isJson ? await response.json() : {}
    if (!response.ok || !result.redirect_to) {
      throw new Error(result.error_description ?? "Sign-in was rejected.")
    }
    window.location.assign(result.redirect_to)
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Sign-in failed."
    button.disabled = false
  }
})
`;

const LOOPBACK_WARNING = `
<p><strong>Warning:</strong> that address is an app on this computer. Continue only if you have just started connecting it yourself.</p>`;

/** The page that signs the user in with Google (Firebase JS SDK from the CDN) and posts the ID token to the callback. */
export function renderLoginPage(input: LoginPageInput): string {
  const config = {
    firebase: input.firebase,
    authEmulatorUrl: input.authEmulatorUrl,
    callbackUrl: input.callbackUrl,
    pendingId: input.pendingId,
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TaleWeaver sign-in</title>
<style nonce="${input.cspNonce}">
body { font-family: system-ui, sans-serif; max-width: 28rem; margin: 4rem auto; padding: 0 1rem; }
button { font-size: 1rem; padding: 0.6rem 1.2rem; }
#status { color: #b00020; }
</style>
</head>
<body>
<h1>TaleWeaver</h1>
<p><strong>${escapeHtml(input.clientName)}</strong> (a name the app chose for itself, not verified) wants to connect to your TaleWeaver account.</p>
<p>After you sign in, your browser goes back to <strong>${escapeHtml(input.redirectHost)}</strong>.</p>${input.redirectIsLoopback ? LOOPBACK_WARNING : ""}
<button id="sign-in" type="button">Sign in with Google</button>
<p id="status" role="alert"></p>
<script type="application/json" id="config">${jsonForScript(config)}</script>
<script type="module" nonce="${input.cspNonce}">${pageScript}</script>
</body>
</html>
`;
}
