---
name: forja-adoption
description: forja adoption of this repo (branch chore/forja-adopt) — what was decided and the steps left before the first deploy
metadata:
  type: project
---

The repo was aligned with forja on 2026-12-25 (`/forja:adopt`, forja main `acda5e2`, kits `functions:functions` with the `mcp` feature and `static-web/hugo:site@firebase`, personal visibility) on the branch `chore/forja-adopt`.

**Why:** forja gates (`make check`, `make verify`, the pre-commit hook) and kit layouts replace the hand-made setup.

**How to apply:** the decisions below are settled; the deploy steps are still open and the operator runs every deploy.

Decisions:

- Functions package and codebase `taleweaver-api` (function `mcp`, `europe-west1`, `invoker: "public"`); emulator project `demo-taleweaver-api`.
- `packages/core` moved to `core/`; `project-check` / `project-verify` in the root Makefile gate `core/` and `web/`.
- Hugo site `taleweaver-site` in `site/` (en, es), Hosting site `taleweaver-ai-rpg` (`taleweaver-rpg` is reserved by another project).
- Web Hosting in `web/firebase.json` (target `web`, site `taleweaver-mcp`); no root `firebase.json`. `make dev-stack` runs the full local stack from the generated, git-ignored `firebase.emulators.json`.
- Prettier uses forja's defaults (the project `.prettierrc.json` was dropped).

Before the first deploy (forja `plugins/forja/kits/functions/README.md`, last section, the codebase move from `default`): the branch merged with its gates passing; declare the deployed options of `mcp` (memory, timeout, scaling, concurrency) read with `gcloud functions describe` by the operator, and record its current invokers; start `functions/firestore.rules` from the deployed rules and keep a copy. Then check the result after the deploy (steps 6 and 7).
