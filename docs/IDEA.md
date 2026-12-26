# TaleWeaver MCP

TaleWeaver is a remote MCP server that gives any MCP chat client the tools to act as a D&D 5e-lite dungeon master,
plus a companion web for character sheets, rolls and scenes, and a public site that presents the project.

The design, decisions, phases and backlog live in `docs/DESIGN.md` (Spanish), the reference spec until a `/spec`
change moves the part it touches.

## Layout

- `functions/`: Firebase Cloud Functions (2nd gen) package `taleweaver-api`; the HTTP function `mcp` in
  `europe-west1` serves the MCP endpoint, OAuth 2.1 on Firebase Auth and the REST API. `src/core/` is pure,
  `src/shell/` holds Firebase, Express and the MCP SDK. Firestore rules and indexes live here.
- `core/`: package `@taleweaver/core`, the pure domain shared by the functions and the web: types and zod schemas,
  rules engine, dice, derived sheets, pack parser and validator, puzzle checks.
- `web/`: package `@taleweaver/web`, the companion web (React, Vite, Tailwind, shadcn/8bitcn) on Firebase Hosting
  at `taleweaver-mcp.web.app`, which is also the MCP and OAuth origin.
- `site/`: package `taleweaver-site`, the public Hugo site (English and Spanish) on the Hosting site
  `taleweaver-ai-rpg` (`taleweaver-ai-rpg.web.app`).
- `packs/`, `rules/`, `dm-guide.md`: content packs, the SRD 5.2.1 subset (CC-BY-4.0) and the DM guide, deployed with
  the function.

## Commands

- `make check`: fast gate of every package (typecheck, lint, format); the pre-commit hook runs it.
- `make verify`: full gate (adds the tests in the emulators, the site build, Playwright and Lighthouse, the audit).
- `make -C functions dev`: build and run the Functions, Firestore and Auth emulators on `demo-taleweaver-api`.
- `make -C site dev`: Hugo dev server.
- Deploys are run by the operator only.
