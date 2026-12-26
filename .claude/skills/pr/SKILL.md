---
name: pr
description: Take the current work to an open PR (commit, push, open the PR) by running only the steps not yet done, then hand over the merge
argument-hint: "[issue reference]"
disable-model-invocation: true
---

Invoking this skill is the approval to branch, commit, push and open a PR for the current work, and it is the push ask of `/push` (no waiting for a "yes"). It never merges. It orders other skills and references their rules. Skip each step whose condition is false; a failure stops the run with the reason and no later step runs.

Issue: `$ARGUMENTS` (a number, `owner/repo#N` or a URL), called `<issue>` below. Base: `origin/main`, or `main` without a remote.

0. Ready (stop, never ask, with the reason):
   - `git branch --show-current` empty (detached HEAD).
   - On `main` with `git status --short` empty: with a remote and `git rev-list origin/main..main` non-empty, "commits on main: move them to a branch (operator)"; otherwise "nothing to take to a PR".
   - On `main` with changes and a remote: `git fetch origin`, then `git rev-list --left-right --count main...origin/main`; stop when `main` is ahead, behind or diverged.
   - On a branch with a remote: `git fetch origin`. No commit in `origin/main..HEAD` and a clean tree: "nothing to take to a PR". Stacked: a commit of `origin/main..HEAD` is also on another branch (`git branch -a --contains <first such commit>` lists one besides the current branch and its upstream); PRs go against `main` only. A branch only behind `origin/main` is fine: `/merge` judges mergeability.
1. Uncommitted changes: run `/commit` (it creates the branch on `main`). Paths it leaves out on purpose are reported, not a failure.
2. No remote (`git remote` empty): tell the operator to run `/merge <branch>`, never run it, and stop.
3. Apply the `/push` checks on every run, with the signature check over every commit of `origin/main..HEAD` (the `/push` range only decides what to push). Report the branch, the commits with signature status and the check results. Push as `/push` does only when there are commits not on the remote.
4. PR: `gh pr list --head <branch> --state all --json number,url,state,headRefOid`. An `OPEN` entry wins: report it, open no other. A `MERGED` or `CLOSED` entry counts only when its `headRefOid` equals `git rev-parse HEAD`, otherwise treat it as none. `MERGED`: report and stop. `CLOSED`: ask before opening a new one. None: write the body to `scratchpad/pr-body.md` and run `gh pr create --base main --title '<title>' --body-file scratchpad/pr-body.md`.
   - Title: Conventional, from `origin/main..HEAD`, single-quoted so the shell expands nothing.
   - Body: what changed and why, then `Fixes <ref>`: `<issue>` if given, else the `N` of the `openspec/changes/<N>-*` (or `openspec/changes/archive/*-<N>-*`) directory the branch adds; none found: ask the operator. `<ref>` is `#N` in the current repo, `owner/repo#N` for another repo. Never turn a `Refs` into `Fixes`. End with the pull request attribution lines per the base rules (Git).
5. Hand over: `/merge <PR>` from its step 1, `<PR>` being the number from the lookup or the PR just created (its checks decide whether the merge line is handed over). Never run `gh pr merge`. Report the PR URL.
