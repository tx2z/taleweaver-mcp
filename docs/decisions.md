# Decisions

- D1, 2026-12-28: the site's tag deploy runs without a GitHub deployment environment, tag ruleset or required
  reviewer, which GitHub Free does not offer for a private repository. The Workload Identity provider admits only
  `.github/workflows/deploy.yml` of this repository (`repository_id`, `repository_owner_id`) on a `push` of a
  `refs/tags/v*` ref; `WORKLOAD_IDENTITY_PROVIDER` and `DEPLOY_SERVICE_ACCOUNT` are repository variables. Restore the
  forja setup (environment, tag rule, reviewer, `environment` in the provider condition) when the repository becomes
  public; a paid plan alone brings back the environment and the tag rule, not the required reviewer. Owner: `.github/workflows/deploy.yml`.
- D2, 2026-12-29: the code is licensed under MIT and the content (`packs/`, `rules/`, `dm-guide.md`) under CC-BY-4.0.
  Owner: `README.md` (License).
- D3, 2026-12-29: donations go through Ko-fi, linked from the site footer, the README and the GitHub Sponsor button; never
  from the companion web or the MCP responses, so a game is not interrupted. Owner: `site/hugo.toml` (`donateUrl`).
- D4, 2026-12-29: the repository goes public with its current git history instead of a new single-commit repository; the
  personal details left in old commits are few and accepted. Owner: this log.
- D5, 2026-12-30: `FIREBASE_ACCOUNT` keeps the operator's account email in the kit Makefiles, an exception to the "no emails"
  rule of `.claude/rules/forja/public.md`: it is not a secret and it stops a deploy with another account. The owner name
  and contact email of the site and the license are public on purpose. Owner: `functions/Makefile`, `site/Makefile`.
- D6, 2026-12-30: replaces D1, now that the repository is public. The site's tag deploy runs in the `production` environment
  (only `v*` tags, the operator as required reviewer, the two deploy variables), and a tag ruleset lets only repository
  admins create, move or delete `v*` tags. The Workload Identity provider also requires `environment` to be `production`
  and keeps the workflow and event checks of D1. Owner: `.github/workflows/deploy.yml`.
