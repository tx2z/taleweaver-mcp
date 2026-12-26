---
name: push
description: Check the gates and push the current branch to origin after confirmation
disable-model-invocation: true
---

Invoking this skill is the ask to push; still show the result of the checks and wait for a "yes".

## Checks (a failure of 1-3 refuses the push, with the reason)

1. Branch: `git branch --show-current` is not `main`.
2. What goes out: `git -c log.showSignature=false log <base>..HEAD --format='%h %G? %s'`, where `<base>` is `origin/<branch>`, or `origin/main` when the branch has no upstream. Every commit must show `%G?` = `G`. Anything else refuses the whole push (no partial push); tell the operator to re-sign, they run it themselves: `! git rebase --exec 'git commit --amend --no-edit -S' <base>`.
3. Gate: a `/verify` pass is accepted per the acceptance rule in `/verify` (full, or the light gate for a docs-only diff). Otherwise run it first. The full gate, `make verify`, includes the manual-test check (`make manual-check`); a failure there means run `/manual-test`.
4. Knowledge base: `make kb-check`. On failure it does not block the push: report it as a warning with the `/update-kb` proposal (CI enforces it where the kit's workflow runs `make kb-check`).

## Push

Show branch, commits with signature status and the check results; after the "yes":

```bash
git push origin <branch>        # branch with an upstream
git push -u origin <branch>     # new branch
```

Never force-push, never push tags, never push another branch than the current one. Then propose `/pr` unless a PR exists; run it only if asked.
