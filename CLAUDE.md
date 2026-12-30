# TaleWeaver MCP

Remote MCP server (Firebase Cloud Functions + Firestore) that gives any MCP chat client the tools to act as a D&D 5e-lite dungeon master, plus a companion web (Firebase Hosting) for character sheets, rolls and scenes.

- Design, decisions, phases and the deferred backlog: `docs/DESIGN.md`. Read it before any work; it is the single source of truth.
- Content packs: `packs/<pack-id>/` (format in DESIGN.md section 6).
- What the project is, its layout and commands: `docs/IDEA.md`. forja rules: `.claude/rules/forja/`.

## Where the code differs from the forja rules

The files in `.claude/rules/forja/` describe the kit's starter; here the code and `docs/kb/` win on these points:

- `functions.md`: the function is `mcp`, an Express app (`functions/src/shell/app.ts`) with `invoker: "public"`. Errors are JSON bodies, not problem responses; `/api` bodies are limited to 2 KB; the emulator guard is in `functions/src/shell/mcp.ts` and checks `FIREBASE_AUTH_EMULATOR_HOST`; `firestore.rules` opens reads and denies the rest by default.
- `feature-mcp.md`: the installed MCP SDK speaks protocol revision 2025-11-25, not 2026-07-28. Clients register dynamically, so a `client_id` has no host to show. Loopback redirect URIs include `localhost` and match on any port (RFC 8252). The sign-in cookie is `__session`, the only one Hosting forwards, so it cannot have the `__Host-` prefix.

## Development

- `make check` is the fast gate (typecheck, lint, format; the pre-commit hook runs it); `make verify` is the full gate (adds the tests in the emulators, the site build with Playwright and Lighthouse, and the dependency audit).
- Emulators: `make dev-stack` builds the web and the functions, writes the git-ignored `firebase.emulators.json` from `web/firebase.json` and `functions/firebase.json`, then serves everything (JDK 25, project `demo-taleweaver-api`; hosting 5080 is the app origin, functions 5081, auth 9299, firestore 8280, UI 4300). `make -C functions dev` runs only the kit emulators, on the kit ports.
- Web (`web/`, React + Vite + Tailwind v4 + shadcn/8bitcn): `pnpm --filter @taleweaver/web dev` serves it with hot reload; `vite build` writes `web/dist` (git-ignored), which Hosting serves. Add components with `pnpm dlx shadcn@latest add @8bitcn/<name>` from `web/`.
- Player invites in the emulators only work from `http://localhost:5080` (the Hosting emulator): the API requires `Origin` to equal `PUBLIC_BASE_URL`, so neither `127.0.0.1:5080` nor the Vite dev server can create or use invites.
- Deploy: `make -C functions build` bundles the functions into `functions/dist` (git-ignored); the operator deploys with `make -C functions deploy` (functions, Firestore), `make -C site deploy` (the Hugo site) and `pnpm exec firebase deploy --project prod --only hosting:web` from `web/` (the companion web). Parameters come from `functions/.env.<projectId>` (`.env.demo-taleweaver-api` is the emulator one):
  - `PUBLIC_BASE_URL`: public origin, the OAuth issuer (`https://<project>.web.app`, no path).
  - `WEB_API_KEY`: public API key of the Firebase web app.
  - `WEB_AUTH_DOMAIN`: auth domain for the login popup; the Hosting domain (`<project>.web.app`), which must be an authorized redirect of the Google OAuth client.
- `.envrc` (direnv) scopes the gcloud config to `./.gcloud`.
