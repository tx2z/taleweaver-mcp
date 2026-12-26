---
name: sweep
description: Run critic agents in parallel on the current changes, triage their findings, fix what matters and discard the rest
argument-hint: "[path]"
---

Scope: `$ARGUMENTS` if it names a path; otherwise the branch diff against its base (`git diff <base>...HEAD`) plus uncommitted and staged changes. Nothing to review: say so and stop.

## 1. Pick lenses

Lenses and what each hunts for: `critic` agent. Always QA, SA, SE. Add from the changed paths:

- SPEC when `openspec/changes/<N>-*/` exists for the work.
- QE when test files changed or testable logic was added without tests.
- UX when UI files changed.
- PERF for hot paths (loops, queries, renders, caching, unbounded lists).

## 2. Spawn

One `critic` agent per lens, all in one message, in parallel. Always `subagent_type: "critic"`, never a general-purpose agent; if `critic` is unavailable, review inline. Each gets the diff, the changed files, `LESSONS.md` and, for SPEC, the spec deltas. Calibration, `[LESSON]` tagging and the finding format are the critic's.

## 3. Triage

Decide each finding yourself, with one-line reasons:

- FIX NOW: a real bug, a real security hole, a violation of a project rule, a `[LESSON]` recurrence, or a finding several lenses share.
- QUICK WIN: small low-risk polish of a few lines inside the current diff. If it grows or touches unrelated files, demote to DEFER.
- DEFER: valuable but large or risky (refactor, redesign, new test suite).
- DISCARD: false positive, nitpick, abstraction for a one-time pattern, hypothetical future problem.

## 4. Fix and re-review

Apply a QUICK WIN of 3 lines or fewer inline; delegate every FIX NOW and larger QUICK WIN to `coder` (the finding, files, acceptance check). Then `/verify phase <filter covering the fixed code>`, unless the full `/verify` follows immediately with no edit in between. Re-review a fix only if it closed a CRITICAL or HIGH finding, touches auth, secrets, data deletion, migrations or build/CI config, or exceeds about 40 changed lines: the same lens reviews the fix diff only, at most one round; stop when a round has no CRITICAL or HIGH finding, and send the remaining MEDIUM and LOW findings to the PR notes.

## 5. Deferred items

Present DEFER items per base Decisions: what it is (name the file and flow), worst realistic outcome, user impact, effort (S/M/L), fix risk, your recommendation. Wait for the decision (fix now / issue via `/add-issue` / skip) before the next; record decisions, then execute them all after the last answer. Fixes decided in one review share one branch; only items sent to an issue get their own. Never file an issue or fix a deferred item without a decision.

## 6. Summary and lessons

Show tables: Fixed (lens, severity, type, file, what), Deferred (lens, severity, file, worst case, effort, issue filed), Discarded (lens, file, why). Then spawn the `librarian` agent with every FIX NOW and QUICK WIN finding (what, where, how fixed), every `[LESSON]` recurrence and today's date; it filters and writes `LESSONS.md` itself, with no operator approval. Relay its `N new, M bumped, K rejected` line. Never send DEFER or DISCARD items.
