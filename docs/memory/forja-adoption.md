---
name: forja-adoption
description: Pending /forja:adopt of this repo — blockers, prep already done, and the forja recommendations for each plan item
metadata:
  type: project
---

The repo is being aligned with forja (`/forja:adopt` with `--kit functions:functions --kit static-web/hugo:site@firebase --feature mcp`, personal visibility). Recommendations below come from the forja session on 2026-12-22 (forja main `54e5c81`); the operator decides each one in the adopt plan.

**Why:** the first adopt attempts stopped on kit mismatches; forja was fixed and the repo was prepared so the re-run passes forja's gates.

**How to apply:** before re-running `/forja:adopt`, run `/reload-plugins`, then check the blockers below and use these items as the starting proposals.

Blockers:

- tx2z/forja#47: the functions kit's `build.mjs` does not copy `functions/.env.<projectId>` into `dist/functions/`, and `deployAssets` rejects hidden names. Do not re-run adopt until a forja session reports the fix on forja main.
- Functions codebase: the kit names it after the package (`--name`, e.g. `taleweaver-mcp`); prod has `mcp` in codebase `default`. The CLI behaviour on that move is unverified, so no deploy after adopt until forja documents the migration step.

Prep already done on main (2026-12-22): JDK 25 + firebase-tools 16.0.1, `functions/src` split into `core/` and `shell/`, forja lint/tsc fixes, Node 24, `deployAssets` in `functions/package.json`, Firestore rules and indexes in `functions/` (indexes seeded from prod: the three TTL `fieldOverrides`), simple-git-hooks removed (no pre-commit hook until adopt's `make hooks`).

Plan items:

- Auth emulator: the kit already runs `functions,firestore,auth`; nothing to declare.
- Firebase files: `functions/firebase.json` (functions, Firestore, emulators) and `site/firebase.json` (Hugo) from the kits; move the `web/` Hosting config (rewrites to `mcp`, SPA fallback, CSP) into `web/firebase.json` + `web/.firebaserc` with a `web` target and drop the root `firebase.json`. Kit emulator ports replace the custom ones (functions 1750-1799, static-web on firebase 1700-1749); give `web/` a port outside them and update `CLAUDE.md` and [[local-ui-preview]] in the same change.
- `web/` and `packages/core` have no kit: adopt proposes `project-check` (pre-commit) and `project-verify` (with tests) to gate them; no hand-written `check:` line.
- Workspace: move `packages/core` to `core/` (members are direct children of the root); take forja's `pnpm-workspace.yaml` settings and move versions shared by several packages to `catalog:`. Adopt refreshes the lockfile.
- CI and `CLAUDE.md` point at `make check` / `make verify` during adopt (no Makefile before it). `docs/DESIGN.md` still says the pre-commit hook runs `pnpm check`: align it then.
- Hugo site: `--name taleweaver-site`, Firebase site id `taleweaver-site` if free (operator creates it); domain and `--languages` (en or en,es) are open.
- Visibility: personal now; `/forja:visibility public` at the open-source prep.
