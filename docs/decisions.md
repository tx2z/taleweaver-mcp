# Decisions

- D1, 2026-12-28: the site's tag deploy runs without a GitHub deployment environment, tag ruleset or required
  reviewer, which GitHub Free does not offer for a private repository. The Workload Identity provider admits only
  `.github/workflows/deploy.yml` of this repository (`repository_id`, `repository_owner_id`) on a `push` of a
  `refs/tags/v*` ref; `WORKLOAD_IDENTITY_PROVIDER` and `DEPLOY_SERVICE_ACCOUNT` are repository variables. Restore the
  forja setup (environment, tag rule, reviewer, `environment` in the provider condition) when the repository becomes
  public; a paid plan alone brings back the environment and the tag rule, not the required reviewer. Owner: `.github/workflows/deploy.yml`.
