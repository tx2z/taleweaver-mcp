# Auth

Sources: [`shell/oauth/provider.ts`](../../functions/src/shell/oauth/provider.ts), [`identity.ts`](../../functions/src/shell/oauth/identity.ts), [`resource.ts`](../../functions/src/shell/oauth/resource.ts), [`secrets.ts`](../../functions/src/shell/oauth/secrets.ts), [`converter.ts`](../../functions/src/shell/oauth/converter.ts), [`core/oauth/schemas.ts`](../../functions/src/core/oauth/schemas.ts), [`core/oauth/loginPage.ts`](../../functions/src/core/oauth/loginPage.ts)

The server is its own OAuth authorization server for MCP clients and uses Google sign-in (Firebase Auth) to identify the user. The web's own sessions are a different mechanism: [rest-api.md](rest-api.md).

## Who does what

`FirebaseOAuthProvider` implements the MCP SDK's `OAuthServerProvider`. The SDK handlers mounted by `createApp` ([`app.ts`](../../functions/src/shell/app.ts)) parse requests, validate `client_id`, `redirect_uri` and PKCE (S256), and call the provider. `createApp` also builds the metadata: `token_endpoint_auth_methods_supported: ["none"]` and `authorization_response_iss_parameter_supported`; `addIssuerToRedirects` puts `iss` on the SDK's error redirects.

## Flow

1. **Discovery.** `/mcp` without a valid token answers 401 pointing at the protected resource metadata (`requireBearerAuth`); the metadata names this origin as the authorization server.
2. **Registration** (`POST /register`, `clientsStore.registerClient`). Public clients only: any other `token_endpoint_auth_method` is refused, and redirect URIs must be `https`, or `http` on a loopback host (`LOOPBACK_HOSTS`). `getClient` looks up UUID ids only.
3. **Authorize** (`authorize`). Rejects another `resource`, stores a pending request (`PENDING_AUTH_TTL_SECONDS`), sets the `__session` cookie (`NONCE_COOKIE`, the only cookie Hosting forwards; `HttpOnly`, `SameSite=Strict`, path `/login/callback`) and returns the login page. An existing well-formed nonce is reused, so parallel sign-ins in one browser all complete.
4. **Login page** (`renderLoginPage`). Shows the unverified client name and the redirect host, warns when that host is a loopback one (`LOOPBACK_WARNING`), signs in with a Google popup using the Firebase JS SDK from the CDN, and POSTs `pendingId` and `idToken` to the callback. `loginPageCsp` is its CSP.
5. **Google identity** (`googleIdentity` in [`identity.ts`](../../functions/src/shell/oauth/identity.ts)). The ID token must verify (revocation checked), come from `google.com` and have a sign-in at most five minutes old.
6. **Callback** (`handleLoginCallback` in `app.ts`, then `completeLogin`). In one transaction: the pending request must exist, be unexpired and match the cookie's nonce; it is deleted and a single-use code is written. The answer is `redirect_to` with `code`, `state` and `iss`.
7. **Code exchange** (`POST /token`). The SDK checks the verifier against `challengeForAuthorizationCode`; `exchangeAuthorizationCode` checks client, expiry, `redirect_uri` and `resource` when sent, marks the code used and issues an access and a refresh token.
8. **Refresh** (`exchangeRefreshToken`). The user must still be active (`Identity.isActiveUser`). The refresh token is marked used and a new pair issued; requested scopes may only narrow the access token, and the new refresh token keeps the original expiry.
9. **MCP requests** (`verifyAccessToken`). Looks up the hash, requires an unexpired access token and returns `uid` in `extra`, which tools receive ([mcp-tools.md](mcp-tools.md)). The middleware compares the token's `resource` with the MCP URL.

Reusing a used code or refresh token revokes the whole family (`revokeFamily`): every token with that `familyId`.

## Lifetimes

Constants in [`provider.ts`](../../functions/src/shell/oauth/provider.ts): `ACCESS_TOKEN_TTL_SECONDS` (1 hour), `REFRESH_TOKEN_TTL_SECONDS` (30 days from the code exchange), `AUTH_CODE_TTL_SECONDS` (5 minutes), `PENDING_AUTH_TTL_SECONDS` (10 minutes). Code checks expiry itself; [`firestore.indexes.json`](../../functions/firestore.indexes.json) `fieldOverrides` adds TTL deletion on `expiresAt`.

## Resource and audience

The only protected resource is `mcpResourceUrl(issuer)`. `normalizeResource` compares resources ignoring a fragment and one trailing slash. Every pending request, code and token stores it. The issuer is `PUBLIC_BASE_URL`, which `parseIssuerUrl` requires to be a bare origin. Scopes are stored and returned; no route or tool requires one.

## Stored in Firestore

| Collection | Document id | Content |
|---|---|---|
| `oauth_clients` | client id | the registered client, no secret |
| `oauth_pending` | `hashSecret(pendingId)` | `pendingDocSchema`, with `nonceHash` |
| `oauth_codes` | `hashSecret(code)` | `codeDocSchema`; used codes stay until they expire |
| `oauth_tokens` | `hashSecret(token)` | `tokenDocSchema`, `kind` access or refresh, `used`, `familyId` |

`newSecret` is 32 random bytes in base64url; `hashSecret` is SHA-256 hex, and only hashes are stored ([`secrets.ts`](../../functions/src/shell/oauth/secrets.ts)). Schemas are in [`core/oauth/schemas.ts`](../../functions/src/core/oauth/schemas.ts); `timestampConverter` stores dates as Timestamps and validates on read and write. Clients cannot read these collections ([`firestore.rules`](../../functions/firestore.rules)).

## Rate limits

The SDK's per-address limits on `/register` and `/authorize` follow `AppDeps.rateLimits`; the limit on `/token` is off, because token requests come from shared client backends. The per-user limit of `/mcp` is in [architecture.md](architecture.md). There is no revocation endpoint.
