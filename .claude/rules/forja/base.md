# Base rules

Universal rules for every project. Each rule has one owner: skills own procedures (`.claude/skills/<name>/SKILL.md`),
kits own what the gates run, this file owns the rest. Kit and visibility rules in `.claude/rules/forja/` add to these.

## Process

- Order: intake (`docs/IDEA.md`) → spec (OpenSpec change for the vertical slice) → scaffold (must build) → one
  end-to-end vertical slice → iterate → ship.
- `docs/` and `openspec/specs/` are the source of truth. `openspec/specs/` is the living spec; there is no SPEC.md.
- A deviation from the spec or design updates it in the same change.
- Work chain per issue: `/add-issue` → `/spec` (features and behaviour changes only; bugs and chores skip it) →
  `/fix-issue` → `/sweep` → `/verify` → `/commit` → `/pr` → `/merge` (operator).
- `/update-kb` after code changes, before `/push`; `/init-kb` once the first feature has landed.
- `/fix-issue` is the approval to branch, commit, push and open the PR for that issue. It is not approval to merge.
- `/pr` is the approval to branch, commit, push and open the PR for the current work. It is not approval to merge.
- Other skills: `/push`, `/manual-test`, `/learn`, `/autonomous-mode`, `/autonomous-back`, `/init-kb`, `/update-kb`,
  `/release`. Read the skill before doing its job; never restate or improvise its steps.
- Work is tracked in GitHub Issues.
- No remote (`git remote` empty): the same chain without issues, `/add-issue`, `/fix-issue`, `/push` and PRs; `/merge`
  merges locally.

## Simplicity

- KISS, DRY, clean code, current best practices, no overengineering.
- Build only what the agreed scope uses now: no speculative features, layers, options or extension points.
- One owner per rule or behaviour: reference it, never restate it (specs, plans, code).
- Prefer the simplest path and framework defaults over custom mechanisms.
- Added complexity needs a concrete requirement; otherwise remove it.

## Code and comments

- Code, identifiers, comments, docstrings and log messages are in English.
- Default to no comment. Add one only for a contract, an invariant or a hidden constraint.
- A comment never narrates a change and never cites a PR, issue or task id (git has that).
- Generated files are never edited by hand: edit the source and regenerate.
- Test-first for bugs: write the failing test, then fix.

## Git

- Commits are signed. Unsigned commits are allowed only in autonomous mode: they are parked, and the operator
  re-signs them. `/push` refuses any unsigned commit.
- Never commit directly to `main` (the local `/merge` merge commit is the only exception) and never push to `main`.
- Branch per issue: `feat|fix|chore|docs|refactor/<area>-<desc>`. `/commit` on `main` with changes creates it from
  `main` (the agent names it and reports the name).
- Commits are atomic, Conventional Commits, staged by explicit path.
- PR title is Conventional, the body has `Fixes #N`, merge strategy is a merge commit (with or without a PR).
- No commit without approval: `/commit` is the approval, and so is approving a piece of work, for its commits
  once `/verify` passes (never ask again). The skill owns who runs it.
- `git push` always needs a separate, explicit ask (`/push` or `/pr` is that ask). Never push unasked.
- Never `--no-verify`.
- Attribution names the orchestrator (the session talking to the operator), never the committer, coder or any
  other subagent. Use the harness-provided attribution lines verbatim; the orchestrator passes them to the
  committer. Fallback: `Co-Authored-By: <orchestrator model> <noreply@anthropic.com>`. Never hardcode a model.
- A release is a `v*` tag on `main`, created and pushed by the operator; release skills start from a clean, current
  `main` with a passing `/verify`.
- Operator-only, never run by an agent: merging a PR (`/merge` hands over `gh pr merge`), tags, releases, production
  deploys, history rewrites (rebase, amend, force push), repository creation and visibility changes. Hand over the
  exact command as a `! …` line.
- Shared working tree: other agents may be editing it. Never use `git stash`, `git checkout --`, `git reset`,
  `git clean` or `git restore` to isolate your work. Stage by explicit path, never `git add -A` or `git add .`.
- Check the base branch is current before opening a PR.
- The `git-guard` hook catches common accidental forms of the git and gh rules above, and also production
  deploys, secret reads and snapshot acceptance (`make deploy`, `wrangler deploy|secret`, platform deploy and secret
  commands (see each platform's rules), `op read|run|inject`, `cargo insta accept`); it is not a security boundary. Run
  these commands plainly, one per line. A block is a rule, not an obstacle: never look for another way around it.
- Bash writes to gate files (Makefile, `.githooks/`, `.claude/settings.json`, workflows) are not intercepted by
  any hook; edit them only with the Edit and Write tools, which ask the operator.

## Gates

- The Make contract. Base owns the names and when they run; each kit's Makefile owns what they execute.
  - `make hooks`: links `.githooks/pre-commit` into `.git/hooks`. Run once per clone; `/forja:new` runs it at creation.
  - `make check`: fast (format, lint, compile), no tests. The pre-commit hook runs it and nothing else.
  - `make verify-phase FILTER=...`: focused tests while working on a branch.
  - `make verify`: the full gate. Run once, last, before the commit pushed for the PR. `/verify` runs it bounded; the
    skill owns the target and inline vs `verifier`.
- A docs-only diff skips `make verify`; `/verify` defines docs-only and the pass acceptance rule.
- Gate integrity:
  - Zero warnings; known tool warnings listed in a kit Makefile with the suppression note format are not warnings.
  - No suppression comments and no relaxed gate settings unless the operator approved them. The note is
    `approved YYYY-MM-DD` (added by the operator, for a project-time relaxation) or `forja baseline` (shipped in a
    template), on the same line as the suppression or, in a config file, the line above. The gates reject any other
    suppression; each lang and kit rules file lists its own tokens and gate files, never the note format.
  - Gate values (floors, token lists, pins) are Makefile variables declared with `override`; never pass them on the
    make command line.
  - Never lower a threshold, skip a test or delete a test to make a gate pass.
  - Fix the cause of a failing gate.

## Review and lessons

- `/sweep` reviews the diff with parallel `critic` lenses. Triage: FIX NOW, QUICK WIN, DEFER (decided with the
  operator, see Decisions), DISCARD. The skill owns the procedure and the re-review stop rule.
- `LESSONS.md` is written only by the `librarian` agent, through `/learn` or `/sweep`. Read it as a checklist
  before working and again after a context compaction.

## Manual tests

- `/spec` decides which scenarios need a manual case: only those automation cannot cover (UI, device, visual,
  external). Format and procedure: `tests-manual/00-overview.md`. Gate: `make manual-check` (part of `make verify`)
  fails when a changed `tests-manual/NN-*.md` case is not `Passed`.

## Agents

Shipped in `.claude/agents/`. Delegate when it costs less than doing it inline: a known exact edit, a commit of a
reviewed small diff or a run expected to finish within about 120 s (e.g. `make check`, under its normal bound) are done
inline.

- `coder`: writes or edits code, tests and docs from a goal, the files and an acceptance check.
- `verifier`: runs build, lint, typecheck and tests, bounded, and reports pass or fail.
- `committer`: creates commits, only after approval (§Git).
- `critic`: adversarial diff review, one instance per lens, in parallel.
- `librarian`: the only writer of `LESSONS.md`.
- Generic agents (`general-purpose`, `Explore`) always get an explicit `model`; never let them inherit the
  session model.
- Independent agents run in parallel; one heavy job at a time.

## Commands and processes

- Every build, test or long command has a hard wall-clock bound:
  `perl -e 'alarm shift; exec @ARGV' <seconds> <cmd>`. On hitting the bound, report; do not retry blindly.
- Use run-once modes (`CI=1`, `--watchAll=false`, `vitest run`). No watch modes unless asked.
- Stop every process, dev server and container you started before finishing. Kill only what you started.
- Never run two heavy jobs (build, test suite, container stack) at once, including across parallel agents.
- Wait with one bounded command, not a polling loop.
- Read paginated results to the end before concluding something is absent or deleting anything.
- Throwaway files go in `scratchpad/` (gitignored); delete them when done.

## Secrets

- Secrets (keys, tokens, passwords, connection strings) live only in 1Password and are read at runtime with
  `op read "op://<vault>/<item>/<field>"`.
- Never write a secret to disk (repo, `.env`, notes, logs) and never print it in chat or command output.
  Confirm with a length or "ok".
- If storing a secret is blocked, stop and hand the command to the operator.

## Decisions

- One decision at a time, as plain chat text: explain the item, give a recommendation, wait. Exception: obvious ones
  (one reasonable answer, low impact) go together as one numbered list with a recommendation each.
- Decisions: one line each (id, date, decision, owning file) in the decision log: `docs/decisions.md`, created with the
  first decision; forja itself: `discovery/INVENTORY.md`.
