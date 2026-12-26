---
name: fix-issue
description: Implement a GitHub issue end to end on its own branch and open a PR that closes it (does not merge)
argument-hint: "<issue number or URL>"
disable-model-invocation: true
---

Invoking this skill is the approval to branch, commit, push and open a PR for this one issue. It is not approval to merge, and it covers no other issue.

Issue: $ARGUMENTS (a number in the current repo, `owner/repo#N`, or a URL). Repo: `gh repo view --json nameWithOwner -q .nameWithOwner`.

1. Read the issue: `gh issue view <N> --json number,title,body,labels,state,url`. Stop if it is closed.
2. Context. Read `LESSONS.md`, the relevant `.claude/rules/forja` sections and the issue's DoD. If `openspec/changes/<N>-*/` exists, it is the requirements source: it must have an `Approved:` line in `proposal.md`, otherwise stop and ask for `/spec <N>`. A feature or behaviour change with no change at all: tell the operator and suggest `/spec <N>` first; bugs and chores do not need one.
3. Plan the simplest fix (for a feature, `proposal.md` is the description): root cause with `file:line` evidence, files to change, tests (a bug gets a failing test first), DoD checklist. Fix the issue only, no refactor of the neighbourhood.
4. Base branch `main`. With no remote, skip the sync check. Otherwise, before branching: `git fetch origin`, then `git rev-list --left-right --count main...origin/main` (ahead, behind).
   - Ahead: ask whether to push the base first or proceed.
   - Behind: ask whether to fast-forward first or proceed.
   - Diverged: stop and ask how to reconcile.
   - In sync: continue. Never auto-push, auto-pull or auto-rebase.
5. Branch: `git switch -c <type>/<area>-<short-desc> main`, type one of `feat|fix|chore|docs|refactor`, area a short scope word.
6. Implement by delegating to `coder` (goal, files, acceptance checks, the change's `proposal.md`, `design.md`, `tasks.md` and spec deltas); tick `tasks.md` as work completes. Focused tests while working: `/verify phase <filter>`.
7. Close out in this order: `/sweep`; if an OpenSpec change exists, `/manual-test` (all cases must end `Passed`) and `/spec archive <N>`; then `/verify` (full gate, last, after every edit; `/sweep` owns skipping a phase run right before it); then `/commit`. The pass is accepted per `/verify`'s acceptance rule.
8. Push and PR: run `/pr <issue reference>`, passing the reference as given (number, `owner/repo#N` or URL). Stop when it stops: merge is the operator's.

Report the PR URL, commits, gate results and any finding left in the PR notes.
