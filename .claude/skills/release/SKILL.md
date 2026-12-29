---
name: release
description: Release the site - checklist, then hand the operator the tag and push commands; CI deploys
disable-model-invocation: true
---

Releasing means a `v*` tag on `main`, as the base rules define. The operator creates and pushes it; CI builds and
deploys. Never run `make deploy`, tag or push yourself.

## One-time setup (operator, in GitHub)

Needed before the first release; check it is done and hand over what is missing. Never configure it yourself.
A private repository on GitHub Free has neither of the two: follow the GitHub plan note of the platform rules.

- Environment `production` (Settings > Environments) holding the deploy secret or variables named by the platform rules (scoped to
  deploying this one site), with a deployment tag rule that allows only `v*` and a required reviewer other than the
  person who pushes the tag.
- A tag ruleset (Settings > Rules > Rulesets) targeting `v*`: restrict creation and block updates and deletions.

If the release workflow or other release files are missing or must change, create them on a branch through the
normal flow (`/add-issue`, then `/fix-issue`), never on `main`.

## Checklist (any failure stops the release, with the reason)

1. Start from a clean, current `main` with a passing `/verify`, as the base rules require.
2. The one-time setup above is in place.
3. Manual tests: every case in `tests-manual/` ends `**Result**: Passed`; if code changed since, run `/manual-test`.
4. No `[TODO: ...]` on pages meant to be public (`make todo-scan`), unless the operator accepts them.
5. The design gate (`web-design-guidelines`) ran clean on the current layouts and CSS.
6. Angular: `scripts/postbuild.ts` and the platform layer's Makefile (`CSP_FILE`, `CSP_OUT`) change together; after a change
   to either, a clean `make build` fills the script hashes into the file the Makefile names before the tag.
7. Optional: release notes or a `CHANGELOG.md` entry, if the project keeps one.

## Hand over

Pick the next version `vX.Y.Z` (ask if unsure) and give the operator exactly:

```bash
git tag -s vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

Then point them to the deploy run: `gh run watch`.

## After the deploy

When the operator confirms the run is green, verify the live site:

- Fetch the home page of every language, `robots.txt`, `sitemap.xml` and one missing URL (expect 404).
- Check status codes and headers (CSP, HSTS, `nosniff`, cache) with `curl -sI <url>`.
- Check `canonical`, `hreflang` and the language switch on the home pages.
- Report each URL with its status and list anything off. Do not fix on `main`; open an issue.
