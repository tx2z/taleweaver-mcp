---
name: forja-adoption
description: forja adoption of this repo — what was decided and how the first deploy moved mcp to the taleweaver-api codebase
metadata:
  type: project
---

The repo was aligned with forja on 2026-12-25 (`/forja:adopt`, forja main `acda5e2`, kits `functions:functions` with the `mcp` feature and `static-web/hugo:site@firebase`, personal visibility), merged in PR #2.

**Why:** forja gates (`make check`, `make verify`, the pre-commit hook) and kit layouts replace the hand-made setup.

**How to apply:** the decisions below are settled; the operator runs every deploy.

Decisions:

- Functions package and codebase `taleweaver-api` (function `mcp`, `europe-west1`, `invoker: "public"`); emulator project `demo-taleweaver-api`.
- `packages/core` moved to `core/`; `project-check` / `project-verify` in the root Makefile gate `core/` and `web/`.
- Hugo site `taleweaver-site` in `site/` (en, es), Hosting site `taleweaver-ai-rpg` (`taleweaver-rpg` is reserved by another project).
- Web Hosting in `web/firebase.json` (target `web`, site `taleweaver-mcp`); no root `firebase.json`. `make dev-stack` runs the full local stack from the generated, git-ignored `firebase.emulators.json`.
- Prettier uses forja's defaults (the project `.prettierrc.json` was dropped).

First deploy, 2026-12-28 (forja `plugins/forja/kits/functions/README.md`, the codebase move from `default`):

- Before it, the live settings of `mcp` (256MiB, 1 CPU, concurrency 80, ingress `ALLOW_ALL`) were declared in `functions/src/shell/mcp.ts`; the live Firestore rules and indexes matched the repo files.
- The first `make -C functions deploy` failed in Cloud Build because the pnpm deploy bundle lacked `@google-cloud/functions-framework` (issue #5); the old revision kept serving. forja's kit fix added it (PR #6) and the second deploy passed.
- After it, `mcp` carries the label `firebase-functions-codebase: taleweaver-api`, keeps its URL, settings and `allUsers` invoker, runs on `nodejs24`, and is the only function in the project. The `gcf-artifacts` repository in `europe-west1` already had a 1-day cleanup policy.
