# Architecture

Sources: [`functions/src/index.ts`](../../functions/src/index.ts), [`mcp.ts`](../../functions/src/shell/mcp.ts), [`app.ts`](../../functions/src/shell/app.ts), [`server.ts`](../../functions/src/shell/server.ts), [`core/errors.ts`](../../functions/src/core/errors.ts), [`core/src/index.ts`](../../core/src/index.ts), [`core/src/result.ts`](../../core/src/result.ts), [`web/firebase.json`](../../web/firebase.json), [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml)

## Packages

[`pnpm-workspace.yaml`](../../pnpm-workspace.yaml) (`packages`) makes each top-level folder with a `package.json` a workspace package.

| Folder | Package | Holds | Depends on |
|---|---|---|---|
| `core/` | `@taleweaver/core` | Domain rules and zod schemas, no Firebase; public surface in [`core/src/index.ts`](../../core/src/index.ts) | no other workspace package |
| `functions/` | `taleweaver-api` | The server: MCP tools, OAuth, `/api`, Firestore access | `core` |
| `web/` | `@taleweaver/web` | The companion web ([web-app.md](web-app.md)) | `core` |
| `site/` | `taleweaver-site` | The public Hugo site ([site.md](site.md)) | no workspace package |

The direction is `functions` and `web` to `core`, never back. The web and the server never import each other: they share the document and body schemas of `core` and meet in Firestore and in `/api`.

`core` returns `Result`, `ok` and `err` of [`core/src/result.ts`](../../core/src/result.ts), with a `DomainError` code and message. Server failures the model can act on are `ToolError`, and `describeError` gives the loggable form of any error, both in [`core/errors.ts`](../../functions/src/core/errors.ts).

Game content (packs, rules, DM guide) is read by `loadContent` in [`content.ts`](../../functions/src/shell/content.ts); see [content.md](content.md).

## The one Cloud Function

[`index.ts`](../../functions/src/index.ts) calls `setGlobalOptions` (region `europe-west1`) and exports `mcp`, built by `createMcpFunction` in [`mcp.ts`](../../functions/src/shell/mcp.ts). It is a public `onRequest` function that serves MCP, OAuth and `/api`.

[`mcp.ts`](../../functions/src/shell/mcp.ts) owns the wiring:

- Module load initialises the Admin SDK and throws when `FIREBASE_AUTH_EMULATOR_HOST` is set and `FUNCTIONS_EMULATOR` is not `"true"`.
- `getApp` builds the Express app on the first request and keeps it, because parameter values are not available while the function is deployed.
- Params: `PUBLIC_BASE_URL` (the origin and OAuth issuer, checked by `parseIssuerUrl`), `WEB_API_KEY`, `WEB_AUTH_DOMAIN`.
- Everything with a side effect (provider, `firebaseSessions`, `cryptoRng`, clock, content) enters `createApp` through `AppDeps`, so another caller can supply its own.

## Request routing

`createApp` in [`app.ts`](../../functions/src/shell/app.ts) registers, in this order:

| Route | Handler | Detail |
|---|---|---|
| `LOGIN_CALLBACK_PATH` (`/login/callback`) | `handleLoginCallback` | [auth.md](auth.md) |
| `/api` | `apiRouter` | [rest-api.md](rest-api.md) |
| `/authorize`, `/token`, `/register` | MCP SDK handlers over the provider | [auth.md](auth.md) |
| `/.well-known/...` | `mcpAuthMetadataRouter` | OAuth metadata |
| `MCP_PATH` (`/mcp`) | `rejectBrowserOrigins`, `requirePost`, `requireBearerAuth`, `limitPerUser`, `handleMcp` | below |
| anything else | 404 `not_found` | |

The app trusts one proxy hop (`trust proxy`), which the per-address rate limits rely on. The last error handler logs `describeError` and answers 500 with a JSON-RPC error.

## Stateless MCP

`/mcp` rejects any request with an `Origin` header (403) and any method but POST (405), and answers 429 to a user over `MCP_RATE_MAX_REQUESTS` a minute, counted in memory by each instance. For each request `handleMcp` creates a new server (`createMcpServer` in [`server.ts`](../../functions/src/shell/server.ts)) and a `StreamableHTTPServerTransport` with `enableJsonResponse` and no session id generator, and closes both when the response closes. What survives between requests is in Firestore; the shared `ToolContext` holds only the store, content, RNG, origin and clock. `createMcpServer` is the list of tool families: [mcp-tools.md](mcp-tools.md).

## Hosting in front

[`web/firebase.json`](../../web/firebase.json) `rewrites` sends `/mcp`, `/authorize`, `/token`, `/register`, `/login/callback`, `/.well-known/**` and `/api/**` to the function `mcp`, so the web, the API and the OAuth issuer share one origin. A last rewrite serves `index.html` for the web's routes (`/campaigns/...`, `/join`, `/play/...`). Its `headers` (CSP and cache) target the web's pages and assets, not the function routes. Deploying: [deploy.md](deploy.md).

## From a tool call to the screen

1. A tool handler writes through `Store` ([`store.ts`](../../functions/src/shell/store/store.ts)): the state and, for what players see, an event ([mcp-tools.md](mcp-tools.md), [data-model.md](data-model.md)).
2. The web listens to those documents with `onSnapshot` (`watchCampaign`, `watchCharacters`, `watchEvents`, `watchMap` in [`data.ts`](../../web/src/lib/data.ts)). The function pushes nothing.
3. [`hooks.ts`](../../web/src/lib/hooks.ts) holds changes back by the reading pace on shared screens ([`pace.ts`](../../web/src/lib/pace.ts), `createPaceQueue`), and the screen draws them ([table-view.md](table-view.md)).

Clients only read Firestore; the web's writes go through `/api` ([`firestore.rules`](../../functions/firestore.rules)).
