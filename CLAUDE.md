# TaleWeaver MCP

Remote MCP server (Firebase Cloud Functions + Firestore) that gives any MCP chat client the tools to act as a D&D 5e-lite dungeon master, plus a companion web (Firebase Hosting) for character sheets, rolls and scenes.

- Design, decisions, phases and the deferred backlog: `docs/DESIGN.md`. Read it before any work; it is the single source of truth.
- Project memory: `docs/memory/README.md`.
- Content packs: `packs/<pack-id>/` (format in DESIGN.md section 6).

## Development

- `pnpm check` is the single verification command (format, lint, typecheck, tests); it also runs in the pre-commit hook.
- Emulators: `pnpm emulators` builds the functions, then serves everything (JDK 21, project `demo-taleweaver`; hosting 5080 is the app origin, functions 5081, auth 9299, firestore 8280, UI 4300).
- Web (`web/`, React + Vite + Tailwind v4 + shadcn/8bitcn): `pnpm --filter @taleweaver/web dev` serves it with hot reload; `vite build` writes `web/dist` (git-ignored), which Hosting serves. Add components with `pnpm dlx shadcn@latest add @8bitcn/<name>` from `web/`.
- Player invites in the emulators only work from `http://localhost:5080` (the Hosting emulator): the API requires `Origin` to equal `PUBLIC_BASE_URL`, so neither `127.0.0.1:5080` nor the Vite dev server can create or use invites.
- Deploy: `pnpm --filter @taleweaver/functions build` bundles the functions into `functions/dist` (git-ignored); `pnpm exec firebase deploy --project prod --only functions,hosting,firestore` uses it (the CLI is the repo's devDependency, not a global install). Parameters come from `functions/.env.<projectId>` (`.env.demo-taleweaver` is the emulator one):
  - `PUBLIC_BASE_URL`: public origin, the OAuth issuer (`https://<project>.web.app`, no path).
  - `WEB_API_KEY`: public API key of the Firebase web app.
  - `WEB_AUTH_DOMAIN`: auth domain for the login popup; the Hosting domain (`<project>.web.app`), which must be an authorized redirect of the Google OAuth client (see `docs/memory/production-firebase-setup.md`).
- `.envrc` (direnv) scopes the gcloud config to `./.gcloud`.
