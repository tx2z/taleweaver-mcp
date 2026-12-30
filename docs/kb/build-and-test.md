# Build and test

Sources: [`Makefile`](../../Makefile), [`functions/Makefile`](../../functions/Makefile), the `.mjs` files and
`package.json` of [`functions/`](../../functions/), [`functions/test/`](../../functions/test/),
[`core/`](../../core/), [`scripts/`](../../scripts/), [`.githooks/pre-commit`](../../.githooks/pre-commit),
[`ci.yml`](../../.github/workflows/ci.yml), [`eslint.config.js`](../../eslint.config.js),
[`eslint.base.js`](../../eslint.base.js), [`tsconfig.base.json`](../../tsconfig.base.json).

## How the gates compose

The root Makefile gives `check` (no tests) and `verify` (full) one prerequisite per part:

- `functions-check`, `functions-verify`: delegate to [`functions/Makefile`](../../functions/Makefile).
- `site-check`, `site-verify`: delegate to [`site/Makefile`](../../site/Makefile) (see [site.md](site.md)).
- `project-check`, `project-verify`: defined in the root Makefile for `core/` and `web/` (`PROJECT_DIRS`): `tsc`,
  ESLint with zero warnings and a Prettier check; `project-verify` adds each package's `pnpm test`.

The `hooks` target links [`.githooks/pre-commit`](../../.githooks/pre-commit) into the repository. The hook runs
`make check` and skips it when the working tree hash matches the last passing run.

[`ci.yml`](../../.github/workflows/ci.yml) (job `check`) runs on pushes and pull requests: `make check`, then
`make functions-verify project-verify`, with JDK 25 and the pinned Hugo. The site's full gate runs in
[`deploy.yml`](../../.github/workflows/deploy.yml), job `verify`, on pull requests.

## Lint and type boundaries

- `functions/` and `site/` lint with `baseConfig` of [`eslint.base.js`](../../eslint.base.js) (no inline ESLint
  comments, no type assertions). `core/` and `web/` use the root [`eslint.config.js`](../../eslint.config.js).
- The pure core of the functions, `functions/src/core`, may import only relative paths inside itself, `zod` and
  `zod/mini` (plus `vitest` in tests): `coreImports` and `relativeStaysInCore` in
  [`functions/eslint.config.js`](../../functions/eslint.config.js). Dynamic `import()` is banned there.
  [`core-boundary.test.ts`](../../functions/test/core-boundary.test.ts) proves the rule rejects violations, and
  [`tsconfig.core.json`](../../functions/tsconfig.core.json) type-checks that folder without Node types.
- The shared `core/` package has no such import rule.

## Function bundle

The `build` target of the functions Makefile runs [`build.mjs`](../../functions/build.mjs), which writes the deploy
source `functions/dist/functions/`: an esbuild bundle (`index.js`, with `@taleweaver/core` inside), a generated
`package.json`, a cut lockfile, `.npmrc` and `pnpm-workspace.yaml` that disable install scripts, the parameter files
and the deploy assets. Only the three packages in `external` are installed at deploy time, at exact versions.

| File | Owns |
|---|---|
| [`build.mjs`](../../functions/build.mjs) | The order of the steps, `external`, the generated manifest |
| [`bundle.mjs`](../../functions/bundle.mjs) | `findLangRoot` (the directory with `.nvmrc`) and `esbuildOptions` |
| [`lockfile.mjs`](../../functions/lockfile.mjs) | `deployLockfile`: the workspace lockfile cut to the external packages and what they need |
| [`assets.mjs`](../../functions/assets.mjs) | `parseDeployAssets` and `copyAssets`: the checked copy of `deployAssets` |
| [`params.mjs`](../../functions/params.mjs) | `listParamFiles`: which `.env` files are copied; an unknown one fails the build |

`deployAssets` in [`functions/package.json`](../../functions/package.json) lists `rules`, `packs` and `dm-guide.md`.
`defaultContentRoot` in [`content.ts`](../../functions/src/shell/content.ts) finds them beside the bundle, or at the
repository root when run from source (see [content.md](content.md)).

## Emulator setups

Both use the project `demo-taleweaver-api` and need the JDK that `require-jdk` checks. Both run in the foreground and
stop after an hour.

- `make dev-stack` (root): the whole app. It builds the bundle and the web in `emulator` mode, then
  [`emulators-config.mjs`](../../scripts/emulators-config.mjs) merges [`web/firebase.json`](../../web/firebase.json)
  and [`functions/firebase.json`](../../functions/firebase.json) into the git-ignored `firebase.emulators.json`, with
  its own ports, Hosting and the Emulator UI. Hosting rewrites reach the local function; the app origin is
  `http://localhost:5080`.
- `make -C functions dev`: Functions, Firestore and Auth only, on the ports of `functions/firebase.json`, no Hosting.

Local use of invites needs the Hosting origin: see [`CLAUDE.md`](../../CLAUDE.md), Development.

## Tests

| Package | Tests | Runner settings |
|---|---|---|
| `core` | [`core/test/`](../../core/test/) | [`core/vitest.config.ts`](../../core/vitest.config.ts): coverage thresholds of 90% |
| `web` | [`web/test/`](../../web/test/) | `test` in [`web/vite.config.ts`](../../web/vite.config.ts): jsdom |
| `functions` | [`functions/test/`](../../functions/test/) | [`functions/vitest.config.ts`](../../functions/vitest.config.ts): Node, one file at a time |
| `site` | [`site/e2e/`](../../site/e2e/) | see [site.md](site.md) |

The `test` target of the functions Makefile builds, then runs Vitest inside `firebase emulators:exec` (Functions,
Firestore, Auth) under the `EMU_BOUND` time limit. `verify-phase` takes `FILTER` and fails when nothing matches.

- [`setup.ts`](../../functions/test/setup.ts) stops any run unless `emulatorEnvProblems`
  ([`emulator-env.ts`](../../functions/test/emulator-env.ts)) finds loopback emulator hosts and a `demo-` project, so a
  plain `vitest run` fails.
- [`harness.ts`](../../functions/test/harness.ts): `startHarness` serves `createApp` in process on a random port,
  against the Firestore and Auth emulators, with a deterministic clock, `ScriptedRng` (every roll must be
  scripted) and rate limits off. By default fixed tokens stand in for OAuth; `startHarness(true)` uses the real
  provider. [`fixtures.ts`](../../functions/test/fixtures.ts) holds sample characters.
- [`bundle.test.ts`](../../functions/test/bundle.test.ts) checks the built `dist/functions/`;
  [`assets.test.ts`](../../functions/test/assets.test.ts) and [`params.test.ts`](../../functions/test/params.test.ts)
  cover the build helpers; [`rules.test.ts`](../../functions/test/rules.test.ts) covers the Firestore rules.
