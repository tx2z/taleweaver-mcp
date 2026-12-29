# Functions rules

Adds to lang-ts and platform-firebase (accounts, projects, deploy, secrets and the JDK check live there). Firebase Cloud
Functions 2nd gen (`firebase-functions/v2`, `onRequest`) and Firestore through the Admin SDK, with a functional core and an
imperative shell. A project has one `functions` kit: a Firebase project has one Functions codebase deployed from this kit
and one `firestore.rules`, and compose refuses the same kit type twice. Sources:
https://firebase.google.com/docs/functions/http-events, https://firebase.google.com/docs/functions/config-env,
https://firebase.google.com/docs/functions/manage-functions, https://firebase.google.com/docs/functions/organize-functions,
https://firebase.google.com/docs/cli#the_firebasejson_file,
https://firebase.google.com/docs/reference/functions/2nd-gen/node/firebase-functions.globaloptions,
https://firebase.google.com/docs/emulator-suite/connect_firestore,
https://firebase.google.com/docs/firestore/security/test-rules-emulator,
https://cloud.google.com/functions/docs/writing/specifying-dependencies-nodejs,
https://cloud.google.com/docs/buildpacks/nodejs and https://github.com/GoogleCloudPlatform/functions-framework-nodejs.

## Architecture

- `src/core`: pure functions and data. No I/O, no clock, no randomness (they are parameters), no `firebase-functions`,
  `firebase-admin` or shell import. Errors are values: functions return the local `Result` (`src/core/result.ts`);
  `throw` is for bugs. Core has its own `tsconfig.core.json` without Node types. An ESLint `no-restricted-imports`
  allowlist on `src/core/**` (`eslint.config.js`, run by `make check`) accepts only relative imports and `zod` (and `vitest` in
  core test files) and bans dynamic `import()`; a local rule there rejects any relative import or export-from whose resolved
  path is outside `src/core` (`../shell/x`, `../../node_modules/x`, `../../test/x`). Widening it is a change to
  `eslint.config.js` and needs operator approval.
- `src/shell`: the HTTP handler, the adapters (Firestore) and everything that reads the environment. It parses input into
  core types, calls core, and maps the `Result` to an HTTP response. `src/index.ts` only sets the global options, runs the
  emulator guard and exports the function (`api`).
- The handler works on Node's request and response (`IncomingMessage`, `ServerResponse`) and reads the body from
  `request.rawBody`, which the Functions framework sets. There is no router: a small route table, and a project that needs
  more adds one deliberately.
- Branded types are declared in core with `$brand` from `zod` and produced by the shell's Zod parsers
  (`.brand<"Name">()`), so no assertion is needed.
- Every error response goes through `sendProblem()` (RFC 9457, `application/problem+json`) with the canonical reason only.
  An unexpected error is logged with `logger.error` and answered 500 without its message or stack.

## Security defaults

- The content-type rule and the body-size rule run before the handler parses the body: every method but GET, HEAD and
  OPTIONS needs `Content-Type: application/json` (415) and a body of at most 4096 bytes (413). Every response carries
  `X-Content-Type-Options: nosniff`. There is no CORS: a browser caller needs an explicit origin allowlist, added deliberately.
- The 4096-byte limit bounds what the handler accepts, not what the framework reads. The Functions framework parses JSON,
  text and urlencoded bodies before the handler runs, with a limit above 32 MB (`src/server.ts` of
  functions-framework-nodejs; the platform caps an HTTP request at 10 MB, https://cloud.google.com/functions/quotas). A
  malformed JSON body is answered by the framework itself (400), never reaching the handler, and its default error page is
  not a problem response: in the emulator it is an HTML page with a stack trace and file paths (the handler cannot change
  it; `test/emulator.test.ts` pins the 400). Keep secrets and internal paths out of anything a request can reach.
- The starter function is private: `setGlobalOptions` sets `invoker: "private"`, so only callers with the Cloud Run
  invoker role reach a deployed function (the emulator does not enforce it). Opening it to the public (`invoker: "public"`)
  is a deliberate change: an MCP server needs it, together with the mcp feature's authentication rules; every other
  public function carries its own authentication (Firebase Auth, OAuth, App Check).
- `firestore.rules` ends in default deny (`match /{document=**} { allow read, write: if false; }`): clients get nothing
  until a project opens a path. The shell writes through the Admin SDK, which bypasses rules, so the shell is the only
  trusted writer. The file is edited only with the Edit and Write tools, which ask the operator (settings `ask`), never with a
  Bash write, and an edit needs a rules test (`test/rules.test.ts`) that proves the new access and still proves the default
  deny. Firestore rules are project-wide: `make deploy` replaces the rules of the whole project.
- Parse every document read back from Firestore with a Zod schema at the adapter; never trust a stored shape.

## Params and secrets

- Read a param or secret value with `.value()` inside the handler (or a lazily built dependency), never at module load: values
  are not available while the deploy loads the module. The platform rules own the rest (params, secrets, who sets them).
- `setGlobalOptions` in `src/index.ts` sets `region` (the scaffold value), `maxInstances` (10), `timeoutSeconds` (60) and
  `invoker`.

## Emulator guard

`src/index.ts` refuses to load when any environment variable whose name ends in `_EMULATOR_HOST`, or
`FIREBASE_EMULATOR_HUB`, is set and `FUNCTIONS_EMULATOR` is not `"true"`, so production code never talks to an emulator.
The check is `checkEmulatorEnv` in core (a function of the environment record, tested in core).

## Tests

- One `vitest.config.ts` (Node environment, no file parallelism, long timeouts, `FUNCTIONS_EMULATOR=true`, `GCLOUD_PROJECT`
  the `demo-<name>` project). `test/setup.ts` throws (through `emulatorEnvProblems` in `test/emulator-env.ts`) unless
  `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are both a loopback host (`127.0.0.1`, `localhost` or `[::1]`)
  with a port from 1 to 65535 and the project id (`GOOGLE_CLOUD_PROJECT` or `GCLOUD_PROJECT`) starts with `demo-`, so a plain
  `vitest run` fails before any test code and a test can never reach a real project; tests that create an app pass the demo
  project id. Core tests sit next to the code; shell, entry, rules, bundle, boundary, emulator and Auth emulator tests live in
  `test/`.
- `make test` builds, then runs vitest once inside `firebase emulators:exec --only functions,firestore,auth` on the demo
  project, bounded with the platform's `EMU_BOUND` (the command runs in its own process group; on expiry the group gets TERM, then
  KILL after 10 seconds, and the recipe fails with exit 124), so no emulator JVM outlives the bound; `firebase-admin` reaches
  the emulators through `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`. It fails when there is no test.
  `make verify-phase FILTER=...` deletes the
  previous JSON report, filters by test name and fails when nothing matches. No test needs a deployed project or the network beyond the emulators. The first run downloads the
  Firestore emulator jar and needs a JDK (`make require-jdk`). The Auth emulator always runs; a project whose functions use
  Firebase Authentication tests them with the Admin SDK `getAuth()` (see `test/auth-emulator.test.ts`).
- Shell tests mount `createHandler` on a `node:http` server bound to `127.0.0.1` on an ephemeral port, give the request its
  `rawBody` as the framework does, and call it with `fetch`; every error status the handler writes asserts
  `application/problem+json` and the `{type,title,status}` body. `test/emulator.test.ts` calls the built function through the
  Functions emulator. Rules tests use `@firebase/rules-unit-testing` (`initializeTestEnvironment` with `firestore.rules` read
  from disk, `assertFails`, `withSecurityRulesDisabled` to seed, `clearFirestore` between tests, `cleanup` at the end).
- `test/core-boundary.test.ts` lints synthetic core files with the ESLint API and expects the import allowlist to reject
  them; widening the allowlist breaks it on purpose.

## Bundle and Firebase files

`make build` runs `build.mjs`: esbuild bundles `src/index.ts` into `dist/functions/index.js` (ESM, target from `.nvmrc`,
the packages of `external` left out) and writes `dist/functions/package.json` with `type: module`, `main`,
`engines.node` (the `.nvmrc` major, the only owner of the Node version), `engines.pnpm` (the version of the lang root's
`packageManager`, which Cloud Build installs) and only `firebase-functions`, `firebase-admin` and
`@google-cloud/functions-framework` at the exact versions of `package.json`, plus `dist/functions/pnpm-lock.yaml`: the workspace lockfile cut to those packages and
everything they need, optional dependencies included (`lockfile.mjs`, from the text alone: no pnpm, cache or network), so the
deploy installs the versions pnpm resolved and audited (Cloud Run functions runs `pnpm install` when it
finds a `pnpm-lock.yaml`). It has no `packageManager`: with one, pnpm 12 refuses the frozen install,
because the cut lockfile does not lock pnpm itself. No code imports the Functions Framework, but with a `pnpm-lock.yaml` Cloud Build fails unless
it is a direct dependency
(https://github.com/GoogleCloudPlatform/buildpacks/blob/main/cmd/nodejs/functions_framework/lib/lib.go). The build throws when the workspace lockfile lacks a pinned version or a needed package, and when one of them
is patched or local (`file:`), which the deploy install cannot reproduce. `dist/functions/.npmrc` (`ignore-scripts=true`) and `dist/functions/pnpm-workspace.yaml`
(`ignoreScripts: true`) make the deploy install run no dependency install script; the buildpack reads a `.npmrc` in the
function directory (https://cloud.google.com/docs/buildpacks/nodejs) and pnpm takes non-registry settings from
`pnpm-workspace.yaml` (https://pnpm.io/settings); that the Cloud Functions build honours either file is not verifiable
without a real deploy. No `workspace:` or `catalog:` reference may reach
`dist/functions/`; every other dependency is bundled from the locked workspace. `dist/` is generated and gitignored; adding
an external package means adding it to `external` in `build.mjs` and pinning it exactly in `package.json`.

- Deploy assets: files the function reads at runtime are listed in the optional `deployAssets` array of the kit's
  `package.json` (non-empty strings; absent or empty means none). Each path is relative to the lang root (where `.nvmrc`
  and `pnpm-workspace.yaml` are), which is the repository root unless the lang root is a sub-path of the repository, where
  assets must live under it. Shared content such as `content/` or `guide.md` is then listable, and content in a sibling kit
  directory is listed as `functions/data`. A path names a file or a folder, copied recursively into `dist/functions/` under
  its base name (`content/` to `dist/functions/content/`). `assets.mjs` copies them last and, before the first copy, fails
  the build naming the entry on: a missing path (each segment must match a real name exactly, including its case), an
  absolute path or one with a `..`, `.`, empty or backslash segment, a name starting with `.` (the entry, a segment or any
  item inside a listed folder: a dot-file such as `.DS_Store` or `.gitkeep` there fails the build and must be removed or
  not created), a symlink (the entry, a parent folder or an item inside a listed folder), anything that is not a regular
  file or folder (socket, FIFO, device) and a destination already in the bundle (two entries with one base name, or a
  generated file name such as `package.json`), ignoring case and Unicode normalisation. After each copy it fails if a
  symlink appeared in the destination; hard links and a source swapped between the check and the copy are accepted.
  Bundled code reaches an asset relative to itself, `new URL("./content/a.md", import.meta.url)`; `firebase.json`'s
  `ignore` list still applies to the upload, so keep asset names clear of it.
- Parameter files: the Firebase CLI and the emulator read them from the functions source, so the build copies them from the
  kit directory into `dist/functions/` under their own names (`params.mjs` lists them): `.env`, `.env.<projectId>` and
  `.env.<alias>` for the projects of `.firebaserc`, and `.env.local` (emulator only). A missing file is not an error. Before
  it touches the old bundle, the build fails naming any other `.env.*` file, except `.env.example`, which is never copied,
  and a parameter file that is not a regular file.
  - The emulators run by project id, so their values go in `.env`, `.env.demo-<name>` or `.env.local`, not `.env.default`.
    `.env.local` overrides the others in `make test` and `make verify` too.
  - Every declared non-secret param needs a value in the files of the deployed project: `make deploy` is non-interactive
    and the CLI then fails on a missing one even when it has a `default`. A value the emulator prompts for is written to
    `dist/functions/.env.local`, which the next build deletes.
  - Their values become plain environment variables of the function; the platform rules (Configuration and secrets) own what
    they may hold and where secrets live (Secret Manager). The `ignore` entries `.env`, `.env.*` and `*.local` of `firebase.json` keep the files themselves out
    of the upload. A secret never goes in a parameter file: see Emulator secrets.
  - The base `.gitignore` ignores all of them, and an ignored file is absent from a CI deploy. To track the one CI needs, the
    operator checks its content, adds `!/.env.<projectId>` to the kit's `.gitignore` and commits the file by hand: agents
    neither read nor stage `.env*` files.
- `firebase.json` has one `functions` entry (`source: dist/functions`, `codebase` the package name, predeploy
  `make build`) with an `ignore` list (`node_modules`, `.git`, `.runtimeconfig.json`, debug logs, `*.local`, `.env`, `.env.*`), and a
  `firestore` entry with `firestore.rules` and `firestore.indexes` (`firestore.indexes.json`, shipped with empty
  `indexes` and `fieldOverrides` arrays; a project adds composite indexes there). The deploy source is the generated
  `dist/functions/`, never `src/`; it is not `dist/` itself, because a `package.json` directly under the lang root would
  join the pnpm workspace (`packages: ["*"]`).
- `make deploy` deploys `functions:<name>,firestore:rules,firestore:indexes` only and always passes `--non-interactive`.
  firebase-tools (verified in 16.0.1, `lib/firestore/api.js` `FirestoreApi.deploy`) lists the indexes and field
  overrides that exist in the project but not in the file and keeps them; the kit never passes `--force`. To remove one
  index, first delete it in the Firebase console or with
  `gcloud firestore indexes composite delete <index-id> --project <project-id>`, then remove it from the file. `--force`
  deletes every index and field override not in the file; never use it unless the file lists every one to keep.
- Seeding the file from production (adopting a project that already has indexes), run from the kit directory, where
  `.firebaserc` defines `prod`, bound to the kit account and without ambient credentials; the temp file keeps a failure
  from truncating the file:
  `env -u GOOGLE_APPLICATION_CREDENTIALS pnpm exec firebase firestore:indexes --project prod --account <account>
  > firestore.indexes.json.tmp`, then, only when it exits 0, `mv firestore.indexes.json.tmp firestore.indexes.json`.
- `make test`, `make verify-phase` and `make dev` run the emulators on `demo-<name>`. Runtime: the Node major of `.nvmrc`;
  `nodejs24` is a Cloud Functions runtime since firebase-tools 14.26.0
  (https://github.com/firebase/firebase-tools/releases/tag/v14.26.0).
- Emulator secrets: the function inherits the environment of the emulators (verified in firebase-tools 16.0.1, `startNode` in
  `lib/emulator/functionsEmulator.js`), so a `defineSecret` gets its local value from a variable with the secret's name and the
  value is never on disk.
  - `make dev` and `make emulators` read the real values from 1Password. List them below the `# --- project ---` line of the
    kit's Makefile, separated by spaces: `DEV_SECRETS := API_KEY=op://<vault>/<item>/<field>`. A reference has no spaces: use the
    ids of a vault or item whose name has them. The emulators do not start when a value is missing.
  - A value already in the environment wins and 1Password is not called. An agent always passes made-up values this way
    (`API_KEY=test make dev`), never the real ones, and so do tests: `API_KEY=test make test`.
  - The emulator still logs `Unable to access secret environment variables from Google Cloud Secret Manager`, because it asks
    there first and a `demo-*` project has none. With the variable set, the function has the value anyway; without it, the
    value is an empty string.
  - Do not use `.secret.local`, the file that message suggests: it holds the secret in plain text, and the emulator reads it
    only from `dist/functions/`, which every build deletes. It stays gitignored and out of the upload in case one is created.

## Deploy roles

What the account that runs `make deploy` needs: the deploy service account of the platform rules (Operator setup), or a
bound `--account` that is not a project Owner. It covers `onRequest` functions without secrets, like the starter; secrets and
event, scheduled or task functions need more. The list comes from the source of firebase-tools 16.0.1 and the linked pages. A real
deploy with a project Owner account passed (2026-12-28); no deploy with only these roles has tested the list.

On the project:

| Role | Needed for |
|---|---|
| Cloud Functions Admin, `roles/cloudfunctions.admin` | Deploy the functions and set who can call them. Cloud Functions Developer is not enough: the CLI refuses a new HTTPS function without `cloudfunctions.functions.setIamPolicy` (https://cloud.google.com/functions/docs/reference/iam/roles) |
| Firebase Rules Admin, `roles/firebaserules.admin` | Test, upload and release `firestore.rules` (https://cloud.google.com/iam/docs/roles-permissions/firebaserules) |
| Cloud Datastore Index Admin, `roles/datastore.indexAdmin` | Deploy `firestore.indexes.json` (https://cloud.google.com/firestore/docs/security/iam) |
| Service Usage Consumer, `roles/serviceusage.serviceUsageConsumer` | `serviceusage.services.use`: the CLI's API checks name the project as quota project (https://cloud.google.com/iam/docs/roles-permissions/serviceusage) |
| Firebase Hosting Viewer, `roles/firebasehosting.viewer` | `firebase.projects.get`, to read the project's Firebase config; the smallest role that has it. Not needed with Firebase Hosting Admin (https://cloud.google.com/iam/docs/roles-permissions/firebasehosting) |

Service Account User, `roles/iam.serviceAccountUser` (https://cloud.google.com/iam/docs/roles-permissions/iam), granted on each
of these service accounts and never on the project, because it lets the deployer act with all their permissions:

- The runtime service account of the functions, by default `<project-number>-compute@developer.gserviceaccount.com`.
- The Cloud Build service account, often the same one: `gcloud builds get-default-service-account --project <project-id>`
  prints it (https://cloud.google.com/build/docs/cloud-build-service-account-updates).
- `<project-id>@appspot.gserviceaccount.com`, only if it exists: the CLI checks it even for 2nd gen functions. When it refuses,
  its message links to the project-level page: grant the role on the account instead.

Before the first deploy, a project Owner does what these roles cannot:

1. Enable the APIs: `gcloud services enable artifactregistry.googleapis.com cloudbuild.googleapis.com
   cloudfunctions.googleapis.com cloudresourcemanager.googleapis.com eventarc.googleapis.com firebase.googleapis.com
   firebaserules.googleapis.com firestore.googleapis.com iam.googleapis.com pubsub.googleapis.com run.googleapis.com
   storage.googleapis.com --project <project-id>`.
2. Create the Firestore database.
3. Grant the Cloud Build service account `roles/cloudbuild.builds.builder` on the project, unless it already has it or Editor.
4. Grant every role above. A deploy is not atomic: the indexes and rules go live before the functions, so a role missing on the
   runtime or Cloud Build account, which the CLI does not check first, leaves new rules in front of the old functions.

Two failures to expect:

- `Error generating the service identity`: every deploy makes this call before it changes anything. `firebase-debug.log` has the
  cause. Google does not document its permission; if the cause is a permission, Service Usage Admin
  (`roles/serviceusage.serviceUsageAdmin`) is an untested guess: remove it again if it does not help.
- `Functions successfully deployed but could not set up cleanup policy`: every deploy ends with this error until the region has a
  policy for old container images, because `make deploy` is non-interactive. It also hides failed functions: they are live only
  if the log above it has no `Functions deploy had errors`. After the first deploy, `gcloud artifacts repositories describe
  gcf-artifacts --location <region> --project <project-id> --format="yaml(cleanupPolicies)"` shows whether the region has one.
  If it does not, a project Owner sets it once, from the kit directory: `env -u GOOGLE_APPLICATION_CREDENTIALS
  pnpm exec firebase functions:artifacts:setpolicy --location <region> --project prod --account <owner-account>`.
