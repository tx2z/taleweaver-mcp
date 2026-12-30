# Deploy

Sources: [`deploy.yml`](../../.github/workflows/deploy.yml), [`functions/firebase.json`](../../functions/firebase.json),
[`site/firebase.json`](../../site/firebase.json), [`functions/.firebaserc`](../../functions/.firebaserc),
[`site/.firebaserc`](../../site/.firebaserc), [`web/.firebaserc`](../../web/.firebaserc), [`.envrc`](../../.envrc).

## What is deployed

All three parts go to the Firebase project `taleweaver-mcp` (the `prod` alias).

| From | What | How |
|---|---|---|
| `functions/` | The HTTP function `mcp` (codebase `taleweaver-api`), Firestore rules and indexes | Operator, by hand |
| `web/` | Hosting target `web`, site `taleweaver-mcp`: the companion web and the rewrites to `mcp` | Operator, by hand |
| `site/` | Hosting target `taleweaver-site`, site `taleweaver-ai-rpg`: the [public site](site.md) | A `v*` tag, through GitHub Actions |

- `mcp` is exported by [`index.ts`](../../functions/src/index.ts), which sets region `europe-west1` with
  `setGlobalOptions`; `createMcpFunction` in [`mcp.ts`](../../functions/src/shell/mcp.ts) makes it publicly invocable.
- The deploy source is the generated `functions/dist/functions/`, rebuilt by the `predeploy` of
  `functions/firebase.json` (see [build-and-test.md](build-and-test.md)).
- The web's rewrites and headers are in [`web/firebase.json`](../../web/firebase.json), described in
  [architecture.md](architecture.md). Its `predeploy` builds the web.
- Each directory's `.firebaserc` maps aliases to projects and Hosting targets to sites. `functions/` and `site/` also
  have a `default` alias on a `demo-*` project for local work.

## Parameters

`PUBLIC_BASE_URL`, `WEB_API_KEY` and `WEB_AUTH_DOMAIN` are declared with `defineString` in
[`mcp.ts`](../../functions/src/shell/mcp.ts). Their meaning and files are in [`CLAUDE.md`](../../CLAUDE.md),
Development. The build copies those files into the deploy source
([`params.mjs`](../../functions/params.mjs), `listParamFiles`).

## The site's tag deploy

[`deploy.yml`](../../.github/workflows/deploy.yml), all steps in `site/`:

1. Pull requests run job `verify`: `make kb-check`, then the site's `make verify`.
2. A `v*` tag runs job `build`: it installs the pinned Hugo, runs `make build` and uploads `public/` with
   `firebase.json` as an artifact.
3. Job `deploy` runs in the `production` environment: it unpacks the artifact, signs in with Workload Identity
   Federation (variables `WORKLOAD_IDENTITY_PROVIDER` and `DEPLOY_SERVICE_ACCOUNT`) and runs `make deploy`.

Who may create tags and approve the run, and why: [decisions](../decisions.md), D6.

## Run by the operator

- Functions, rules and indexes: `make -C functions deploy`.
- Companion web: `pnpm exec firebase deploy --project prod --only hosting:web` from `web/`.
- Site, outside the tag flow: `make -C site deploy` (build first; it uploads the existing `public/`).
- Releases: creating and pushing the `v*` tag on `main`.

The `deploy` target of the two kit Makefiles first runs `guard-direnv` and `whoami`, deploys only `FIREBASE_ONLY` to
`prod` and, outside GitHub Actions, passes `--account` with `FIREBASE_ACCOUNT` and unsets
`GOOGLE_APPLICATION_CREDENTIALS`. The web command has no Makefile target, so none of these checks apply to it.

## direnv scoping

[`.envrc`](../../.envrc) points the gcloud configuration at the git-ignored `.gcloud/` of this repository. Outside
GitHub Actions, `guard-direnv` refuses to deploy unless `CLOUDSDK_CONFIG` is that directory. The Firebase CLI keeps its
own logins; how accounts are bound is in the
[Firebase rules](../../.claude/rules/forja/platform-firebase.md), "Accounts, one per project folder".
