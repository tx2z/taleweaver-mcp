# Firebase rules

Sources: https://firebase.google.com/docs/cli, https://firebase.google.com/docs/hosting/multisites,
https://firebase.google.com/docs/emulator-suite, https://firebase.google.com/docs/functions/config-env,
https://github.com/google-github-actions/auth, https://docs.github.com/en/actions/reference/security/oidc,
https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments,
https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets
and https://github.com/firebase/firebase-tools (README, "Using multiple accounts"). Each kit's `firebase.json` and `.firebaserc` follow the formats there.

## Accounts, one per project folder

- The repository top level has a tracked `.envrc` (direnv) with `export CLOUDSDK_CONFIG="$PWD/.gcloud"`: gcloud and its
  Application Default Credentials are scoped to this repository, and `.gcloud/` is gitignored. Run `direnv allow` once.
  `.envrc` holds no secret. A shell that direnv does not manage, such as a Claude Code session, can keep the `CLOUDSDK_CONFIG` of
  another project although `.envrc` is allowed: there the operator runs `make whoami` and `make deploy` as
  `direnv exec <top level> make -C <kit directory> <target>`.
- The Firebase CLI does not read `CLOUDSDK_CONFIG`; it keeps its own logins. Authorise each account once with
  `firebase login:add`, then bind one to the project directory by running `firebase login:use <email>` inside it. The
  binding lives in the CLI's user config, not in the repository, so it is the first setup step of every clone.
  Never run `firebase login` again or `login:use` outside the project directory to switch accounts: the global account
  stays as it is. The scaffold records the account (`--account`) as `FIREBASE_ACCOUNT` in the kit's Makefile; outside CI,
  `make deploy` passes it as the global `--account` flag (the README of firebase-tools documents the flag for any command)
  and runs with `GOOGLE_APPLICATION_CREDENTIALS` unset, so a stale credentials file cannot override the bound account.
- `make whoami` shows the Firebase account bound to the directory and the gcloud account of `CLOUDSDK_CONFIG`; check it
  before a deploy.

## Projects

- `.firebaserc` maps `default` to `demo-<name>` and `prod` to the real project id. A `demo-*` project has no real
  resources, so a local command cannot reach production. Every local command passes `--project demo-<name>`
  (`make emulators`, previews); only `make deploy` passes `--project prod`. Never run `firebase use`. The scaffold
  refuses a `--project demo-*`: `prod` is always a real project.
- Each kit directory has its own `firebase.json` and `.firebaserc` listing only what that kit deploys, and deploys use
  `--only`. The Firestore files are project-wide: a deploy of `firestore:rules` replaces the rules of the whole Firebase
  project and a deploy of `firestore:indexes` applies one indexes file to it, so exactly one kit of a project owns the
  Firestore files (`firestore.rules`, `firestore.indexes.json`).
- Every Hosting site is a deploy target named after the kit, mapped to its site id in `.firebaserc` (new projects have no
  default site). `firebase target:apply hosting <name> <site-id> --project prod` writes the mapping.
- Emulator support ports are set in `firebase.json` and come from the firebase rows of the port table in
  `kits/README.md` (one range per kit type); the Emulator UI is off in previews. Emulators always run with a `demo-*` project id.
- The Firestore emulator runs on the JVM and needs the JDK major `FIREBASE_JDK_MIN` in the platform Makefile (firebase-tools
  16.0.0 dropped older Java: https://github.com/firebase/firebase-tools/releases/tag/v16.0.0). `make require-jdk` fails with
  the install command otherwise; a kit whose emulators need Java makes every target that starts them depend on it. The Hosting emulator
  needs no Java. A target that runs emulator-backed tests wraps the command in `EMU_BOUND` (platform Makefile) instead of
  `DEV_BOUND`: it kills the whole process group, so no emulator JVM outlives the bound, and exits 124 on expiry.

## Configuration and secrets

- Public configuration uses params (`defineString`, values in `.env.<projectId>` or `.env.<alias>`); no `.env*` file
  holds a secret.
- Secrets use `defineSecret` (Secret Manager) and are set by the operator with the Firebase CLI's Functions secrets
  commands, the value piped from `op read "op://..."`. An agent never sets, reads or lists a secret.

## Deploy

- Deploys run only through `make deploy`, by the operator or by CI on a `v*` tag. An agent never runs `make deploy`. It
  runs only the local `firebase` commands the `git-guard` hook allows (the hook owns the allowlist), no `gcloud`
  command that prints a token, mints a key or reads a secret, and no command that names a credential store (`.gcloud/`,
  the Firebase CLI's user config, gcloud's config directory). The hook blocks the common forms, best effort.
- `make deploy` deploys only the kit's own resources (`--only`) to `prod`, non-interactively, and refuses outside CI
  when `CLOUDSDK_CONFIG` is not the repository's `.gcloud` (direnv not loaded).
- CI authenticates with Workload Identity Federation through `google-github-actions/auth` (`id-token: write`, provider
  and service account in variables of the `production` environment, `create_credentials_file: true`); the Firebase CLI
  then uses the credentials file through `GOOGLE_APPLICATION_CREDENTIALS`. No service account key and no
  `FIREBASE_TOKEN` (`login:ci` is deprecated). The `make deploy` CI branch is keyed on `GITHUB_ACTIONS=true`, which only
  GitHub Actions sets; a locally exported `CI` does not skip the direnv and account checks.

## Operator setup for a real deploy

GitHub plan, check it first: a private repository on GitHub Free has no tag rulesets and no deployment environments (steps 4,
6, 7 and 8), and `gh api repos/<owner>/<repo>/rulesets` answers 403 there. Follow "Private repository on GitHub Free" below
instead. On Free, Pro and Team a required reviewer (step 8) exists only in public repositories.

1. Create the Firebase project and each Hosting site.
2. `firebase target:apply hosting <name> <site-id> --project prod` in the kit directory, and commit `.firebaserc`.
3. Create a deploy service account with the Firebase Hosting Admin role (`roles/firebasehosting.admin`) if a kit deploys
   Hosting, plus the roles each backend kit lists under "Deploy roles" in its rules.
4. Create a dedicated Workload Identity pool (not shared with other repositories) and a GitHub OIDC provider (issuer
   `https://token.actions.githubusercontent.com`) with this attribute mapping and condition (claims: the GitHub OIDC
   reference above; direct federation: https://github.com/google-github-actions/auth):
   - mapping: `google.subject=assertion.sub`, `attribute.repository=assertion.repository`,
     `attribute.repository_id=assertion.repository_id`, `attribute.repository_owner_id=assertion.repository_owner_id`,
     `attribute.environment=assertion.environment`, `attribute.ref=assertion.ref`;
   - condition: `assertion.repository_id=='<id>' && assertion.repository_owner_id=='<id>' && assertion.environment=='production' && assertion.ref.startsWith('refs/tags/v')`.
5. Grant `roles/iam.workloadIdentityUser` on the deploy service account only to the principal set of the repository id,
   `principalSet://iam.googleapis.com/projects/<n>/locations/global/workloadIdentityPools/<pool>/attribute.repository_id/<id>`
   (the `attribute.<name>/<value>` form: https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines).
   The provider condition of step 4 still limits which workflow runs can exchange a token.
6. Set the `production` environment variables `WORKLOAD_IDENTITY_PROVIDER` and `DEPLOY_SERVICE_ACCOUNT`.
7. Add a tag ruleset that restricts creation of `v*` tags to the operator (Restrict creations, the operator in the
   bypass list; rule list above), so no one else can start a deploy.
8. In the `production` environment, set the deployment rule "Selected branches and tags" with one tag rule `v*`, and add
   a required reviewer (environment reference above).

### Private repository on GitHub Free

An alternative the operator approves and records in the decision log. Its first real deploy passed on 2026-12-28 (a Hosting site,
with `roles/firebasehosting.admin` as the only role of the service account). Accepted risk: anyone with write access to the
repository can push a `v*` tag and deploy, with no reviewer. Steps 1 to 3 and 5 stay the same; the others change:

- Workflow: remove `environment: production` from the deploy job of `deploy.yml`. `forja-diff` then reports the file as changed
  in the project, which is expected.
- Step 4: the provider condition checks the workflow and its event instead of the environment. Google requires a mapping for
  every claim of the condition:
  - mapping: that of step 4 without `attribute.environment`, plus `attribute.event_name=assertion.event_name` and
    `attribute.workflow_ref=assertion.workflow_ref`;
  - condition: `assertion.repository_id=='<id>' && assertion.repository_owner_id=='<id>' && assertion.ref.startsWith('refs/tags/v') && assertion.event_name=='push' && assertion.workflow_ref.startsWith('<owner>/<repo>/.github/workflows/deploy.yml@')`.
    Not `job_workflow_ref`: GitHub documents it only for reusable workflows.
- Step 6: set the two variables on the repository.
- Steps 7 and 8: not available. Do the full setup when the repository becomes public or moves to a paid plan.
