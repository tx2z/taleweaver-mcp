---
paths:
  - "**/*.ts"
  - "**/package.json"
  - "**/tsconfig*.json"
  - "**/pnpm-workspace.yaml"
---
# TypeScript rules

TypeScript 6.0, pnpm workspace. Kit rules add to these.

## Toolchain and workspace

- `.nvmrc` at the lang root is the only owner of the Node version (the gates and CI read it); `packageManager` in
  the lang-root `package.json` pins pnpm, with its integrity hash. `pnpm-lock.yaml` is committed and gates install with
  `pnpm install --frozen-lockfile` (`make ts-deps`, which runs at the lang root and only when the lockfile is newer
  than `node_modules`).
- One `pnpm-workspace.yaml`, at the lang root, with the pnpm hygiene settings: `minimumReleaseAge` (7 days),
  `blockExoticSubdeps`, `trustPolicy: no-downgrade`, `strictDepBuilds` with an `allowBuilds` map of reviewed
  packages (added by the kit that needs them), `catalogMode: strict`, `savePrefix: ""` (exact versions) and
  `verifyDepsBeforeRun: error`. Members are direct children of the lang root (`packages: ["*"]`).
- Versions used by more than one package live once in the `catalog:` of `pnpm-workspace.yaml`; packages write
  `"zod": "catalog:"`. A version only one package uses is pinned exactly in that package's `package.json`.
- Gate configuration lives in `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.base.js`, `.prettierignore`, the per-package
  `tsconfig*.json` and `eslint.config.js`, and `.nvmrc`. These gate files need operator approval to edit. A relaxed
  pnpm setting or an excluded package (`trustPolicyExclude`, `allowBuilds`) carries an approval note in a comment
  on the line above.
- A workspace package (`contracts`) is always depended on as `workspace:*`, never by a registry version.
- Packages extend `tsconfig.base.json` and import `baseConfig` from `eslint.base.js`; neither is copied or loosened
  in a package. A package names its own directories in its gates (`eslint src test`, `include`), never `.`, so
  workspace members are not swept in.
- `make ts-audit` runs `pnpm audit --audit-level high`.
- Gated tokens (`make ts-lint`, over `*.ts`, `*.mts`, `*.cts`, `*.tsx` and `*.html` in the package's directories):
  `eslint-disable`, `/* eslint ...*/`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, and `.skip(`, `.skipIf(`,
  `.todo(`, `.fixme(`, `.only(`. Inline ESLint directives are switched off (`noInlineConfig`); change the config
  instead.

## Types

- `tsconfig.base.json` turns on `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`, `erasableSyntaxOnly` and the unused/implicit
  checks. A package never turns one off.
- No `any`, no non-null assertion `!` and no type assertion `as` or `<T>x`, except `as const`. Narrow with type
  guards, `in`, `instanceof` and discriminated unions; get typed values by parsing, not by asserting.
- ESLint runs `strictTypeChecked` and `stylisticTypeChecked` of typescript-eslint with `--max-warnings 0`. Prettier
  (defaults, line length from `.editorconfig`) is the only formatter; `make ts-format-check` gates it. `.prettierignore`
  is for whole-project runs: the gate reads the one in the kit's directory and honours only a line with the operator's
  `approved YYYY-MM-DD` note in a comment on the line above, and every exception (`!`).
- Workspace members (under the lang root) no kit covers get the same check from any ts kit, with the `.prettierignore` at the lang root; plain
  `prettier --check` obeys every ignore line. In the project section of the root Makefile, `project-check` runs
  `@$(MAKE) --no-print-directory -C <ts kit directory> ts-format-check-dirs ARGS="<member> ..."` (no `-C` when the kit sits at the
  project root). Name whole members, relative to the lang root, so their configuration files are checked too, never `.`.
- Prefer discriminated unions and `readonly` data; `type` for unions, `interface` for object shapes. Imports are
  extensionless and type-only imports use `import type` (`verbatimModuleSyntax`).
- Native ESM only: `"type": "module"`, no CommonJS, no `require`.

## Untrusted data

- Everything that crosses a boundary (HTTP body, query, headers, environment, storage rows, `JSON.parse`,
  third-party responses) is `unknown` until a Zod schema parses it at the edge; code behind the edge only sees
  parsed types.

## Dependencies

- Every dependency is justified; prefer the platform and the standard library over a package for one function.
  Add one with `pnpm add <pkg>` (exact version, from the catalog when it is there); never edit the lockfile by hand.
- Never add a cooldown exclusion (`minimumReleaseAgeExclude`); pin to a version past the 7-day cooldown instead.
- A dependency whose install script is not in `allowBuilds` is blocked on purpose: review it before listing it.
