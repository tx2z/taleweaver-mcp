---
name: production-firebase-setup
description: Production Firebase project taleweaver-mcp and the manual console settings the deploy depends on
metadata:
  type: project
---

Production project: `taleweaver-mcp` (alias `prod` in `.firebaserc`), Blaze plan, budget alert 10 EUR, Firestore `(default)` in `europe-west1`, no scheduled backups. Public URL `https://taleweaver-mcp.web.app` (Hosting rewrites everything to function `mcp`); the MCP endpoint is `/mcp`.

Manual console settings that are not in the repo (first set on 2026-12-13):

- Firebase Auth: Google provider enabled; authorized domains include `taleweaver-mcp.web.app`.
- Google Cloud credentials, "Web client (auto created by Google Service)": JavaScript origin `https://taleweaver-mcp.web.app` and redirect URI `https://taleweaver-mcp.web.app/__/auth/handler`. Without them the login popup fails with `redirect_uri_mismatch`, because `WEB_AUTH_DOMAIN` is the `web.app` domain.
- Firestore TTL policies on `expiresAt` for `oauth_pending`, `oauth_codes` and `oauth_tokens` (`gcloud firestore fields ttls update`, with `CLOUDSDK_CONFIG=./.gcloud`). Deletion can lag expiry by up to a day, so the code still checks `expiresAt`.
- Artifact Registry cleanup policy in `europe-west1`: images older than 1 day are deleted (`firebase functions:artifacts:setpolicy`).

Deploy: `pnpm exec firebase deploy --project prod --only functions,hosting,firestore`. The first deploy failed once while APIs were being enabled; the retry worked.

Pending console step for player invites (phase 2): enable the Anonymous provider in Firebase Auth (Authentication > Sign-in method > Anonymous). Until it is enabled, `/join` cannot sign players in. Deploy the Firestore rules together with the functions and hosting, because the player rules and the `/api` routes depend on each other.
