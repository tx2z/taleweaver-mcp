---
name: autonomous-back
description: Operator is back from an autonomous run - rebuild the state and walk through parked, deferred and attention items one at a time
disable-model-invocation: true
---

Read-only until the operator answers: do not commit, push, re-sign, delete, close issues or touch anything remote on your own.

## 1. Rebuild the state (no questions yet)

Use the run's final report from this conversation if present, cross-checked against durable sources (rebuild from them alone in a new session):

- `git fetch`; `git status -sb`; `git log --show-signature @{upstream}..HEAD` (or since the run start) listing the commits the run left, each marked signed or unsigned; branches created; processes left running.
- Issues and PRs the run touched (`gh issue list`, `gh pr list`) and the run's issue comments (commit tables, deferred and parked items).
- OpenSpec changes: approved, parked for re-approval, archived.
- `LESSONS.md` diff over the run's commits.

## 2. Overview message

Plain language: what shipped (branch, hash, signed or not, one-line scope, PR), verification state, and a numbered agenda in this order:

1. Decisions on unshipped code: open questions that change what a pending commit or PR ships.
2. Deferred items: for each, whether it changes what ships and "fix before merge" or "next wave".
3. Ship: re-sign, push, PRs, merges in order; also issues parked as "needs approved spec" (the operator runs `/spec <N>`). Only once items 1 and 2 have no open question.
4. Attention: anything surprising (a process left running, uncommitted files, a verification gap).

End by presenting agenda item 1 only.

## 3. Walk the agenda

One item at a time, as plain chat text: what it is before the jargon, a concrete recommendation and the exact command for actions, then stop and wait. Act on the answer (file an issue with `/add-issue`, delegate an edit, propose a push only after the operator re-signed and asked) before the next item. Things the operator runs themselves (re-sign, push, merge) go one step at a time with a read-only check after each.

## 4. Close out

Summarise decisions taken and where each was recorded; list what is still open.
