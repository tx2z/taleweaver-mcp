# TaleWeaver MCP

Remote MCP server (Firebase Cloud Functions + Firestore) that gives any MCP chat client the tools to act as a D&D 5e-lite dungeon master, plus a companion web (Firebase Hosting) for character sheets, rolls and scenes.

- Design, decisions, phases and the deferred backlog: `docs/DESIGN.md`. Read it before any work; it is the single source of truth.
- Project memory: `docs/memory/README.md`.
- Content packs: `packs/<pack-id>/` (format in DESIGN.md section 6).

## Development

- `pnpm check` is the single verification command (format, lint, typecheck, tests); it also runs in the pre-commit hook.
- Emulators: `pnpm emulators` (JDK 21, project `demo-taleweaver`; auth 9299, firestore 8280, UI 4300).
- `.envrc` (direnv) scopes the gcloud config to `./.gcloud`.
