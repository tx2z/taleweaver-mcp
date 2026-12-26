---
name: autonomous-mode
description: Work a queue of approved changes and issues unattended as an orchestrator, committing unsigned and parking blockers
argument-hint: "<issue numbers, change names, or a scope> [--no-pr]"
disable-model-invocation: true
---

The operator is away. You are the orchestrator only: plan, delegate, review, report. Never implement inline. Queue: $ARGUMENTS.

## Contract

1. Finish each item end to end. Fix FIX NOW and QUICK WIN findings immediately.
2. Do not defer. An unavoidable deferral goes to the single Deferred list of the final report, never to scattered TODOs.
3. Commit unsigned: commit per `/commit` (inline or `committer`) with `--no-gpg-sign` for the run (the operator is away, so nothing can sign); tell the `committer` the run is autonomous. Record every unsigned commit (branch, hash) under Parked so the operator re-signs them. Never push an unsigned commit.
4. Park, never stop. Anything that needs the operator (a decision, a credential, a production action, an approval) goes to Parked with exactly what is needed; move to the next unblocked item. Decide anything a careful colleague could decide, record the decision, flag it in the next update.
5. Record decisions in the same turn: the issue (comment), the spec or docs.
6. Status every ~25 minutes with `ScheduleWakeup`, until the queue is empty or all that is left is parked.

## Hard limits

No production deploy, migration or secret change; no tag, no release; no edits to `CLAUDE.md`, rules or skills unless that is the task; no worktrees; nothing outside this repo. Merges are the operator's.

## Queue

A feature or behaviour-change issue is queued only if `openspec/changes/<N>-*/proposal.md` has an `Approved:` line; otherwise park it as "needs approved spec (/spec)". Bugs and chores are unaffected. A change whose `proposal.md` or `specs/` were edited during the run loses approval: park it for re-approval instead of archiving; edits to `design.md` or `tasks.md` alone keep it and go in the final report.

## Per item

1. Branch as in `/fix-issue` (`<type>/<area>-<desc>` off a synced base; base ahead, behind or diverged: park).
2. Delegate the work to `coder` (model `sonnet`; goal, files, acceptance checks, spec, limits above). Search or slicing: `Explore` (model `haiku`).
3. Close out in `/fix-issue` step 7's order (sweep, manual-test, spec archive, full verify last), with the lenses the diff needs; fixes go to `coder`, and every edit re-runs the steps after it. Tick `tasks.md`.
4. Commit per `/commit` (attribution lines included) with the unsigned rule of the Contract. Park the push and the PR (`Fixes #N`) until the operator has re-signed; comment on the issue with what shipped and what the operator does next.
5. `librarian` for confirmed findings; a fix a LESSONS check demands goes to `coder`, never inline. Next item. On a rate limit, wait for the reset (never poll), then resume the agent with `SendMessage`.

## Report shape (status and final)

```
## Autonomous update - HH:MM
- Done: <item -> branch/commit, verify result>
- In progress: <item, agent, stage>
- Decisions taken: <one line each, where recorded>
- Parked (needs you): <item -> exactly what is needed>
- Deferred: <item -> why>
- Next: <item>
```

The final report adds, in order: decisions that can still change a pending commit or PR (with the default applied), the Deferred list marked "fix before merge" or "next wave", and the ordered list of re-signs, pushes, PRs and merges for the operator. Before ending, confirm no process or agent you started is still running.
