---
name: merge
description: Check a PR and hand the operator the merge command then sync main, or merge a branch locally when there is no remote
argument-hint: "[PR number | branch]"
disable-model-invocation: true
---

Merging a PR is operator-only: never run `gh pr merge`. Handles the one PR or branch asked for, nothing else.

## No remote (`git remote` empty)

Invoking `/merge` is the approval. `<branch>`: the argument or the current branch. After a passing `/verify` (the light gate is allowed for a docs-only diff), run:

```bash
git switch main && git merge --no-ff <branch> && git branch -d <branch>
```

Then report the merge commit and `git status --short` line count. Stop on any failure; never rebase or reset.

## With a remote

Repo: `gh repo view --json nameWithOwner -q .nameWithOwner`.

1. PR: `$ARGUMENTS`, or the PR of the current branch. `gh pr view <N> --json number,headRefName,baseRefName,state,mergeable,statusCheckRollup,url`. Stop and report if it is not `OPEN`, the base is not `main`, or it is `CONFLICTING`. Required checks still running or failing: say so and do not hand over the command.
2. Hand the operator the command and stop; do not run it:
   `! gh pr merge <N> --merge --delete-branch`
   Wait for the operator to confirm the merge is done.
3. Sync local: `git switch main && git pull --ff-only`. If a fast-forward is impossible, stop and report; never rebase, never `git reset`, never drop local commits, never push.
4. Report: PR URL, merge commit, branch deleted, local `main` ahead/behind, `git status --short` line count, and the issue(s) the PR closed. A release is a `v*` tag on `main` pushed by the operator: mention it, never do it.

Shared checkout: if another session works in the same tree, coordinate before switching branches.
