---
name: spec
description: Write, check or archive the OpenSpec change (proposal, design, tasks, spec deltas, manual test cases) for a feature or behaviour change
argument-hint: "[check|archive] <issue number or change name>"
disable-model-invocation: true
---

One approved OpenSpec change per feature or behaviour-change issue lives in `openspec/changes/<N>-<slug>` or `openspec/changes/<slug>` (no issue number); `openspec archive` merges it into `openspec/specs/` after shipping (the living spec). Bugs and chores skip this. The first change of a new project is the vertical slice taken from `docs/IDEA.md`.

This skill writes spec files only: no code, no branch, no commit, no stage. The files travel with the normal `/fix-issue` or `/commit` flow.

Arguments: $ARGUMENTS. `check` runs only the validate and traceability part of Step 4 and edits nothing. `archive` runs the Archive section.

## OpenSpec calls

Always pinned, telemetry off, time-bounded, from the repo root (`openspec <args>` below means exactly this):

```bash
OPENSPEC_TELEMETRY=0 DO_NOT_TRACK=1 perl -e 'alarm shift; exec @ARGV' 180 npx -y @fission-ai/openspec@1.16.0 <args>
```

A call that hits the bound is reported, not retried.

## Steps

1. Bootstrap. If `openspec/config.yaml` is missing, run `openspec init --tools none`. Then `git status --short`: if init created `.claude/commands/opsx/` or `.claude/skills/openspec-*/` (new, untracked), delete exactly those. Report the files created (normally `openspec/` only).
2. Context. Read the issue (`gh issue view <N> --json title,body,labels`; no issue number when there is no remote), `docs/IDEA.md`, `LESSONS.md`, existing `openspec/specs/` and `openspec/changes/`. Scope comes from the issue and IDEA.md only; anything beyond is flagged, not added.
3. Create or revise the change `<N>-<slug>` or `<slug>` (`openspec new change <name>`; revise in place if it exists). Get each artifact's template with `openspec instructions <artifact> --change <name>` and write:
   - `proposal.md`: first line `Issue: <owner/repo>#<N>` (omit without an issue); then Why, What Changes, Capabilities (declare every capability here first: `validate` rejects deltas for undeclared ones), Impact, Out of scope, Compatibility impact ("none" or the additive path).
   - `design.md`: only decisions that are not obvious from the code, plus mechanics (names, error codes, constants, timeouts). Steps that need a deploy go here as post-deploy steps, not in `tasks.md`.
   - `specs/<capability>/spec.md`: `## ADDED|MODIFIED|REMOVED Requirements`; SHALL/MUST wording; at least one `#### Scenario:` (WHEN/THEN) each; MODIFIED repeats the full existing requirement text. Requirements state observable behaviour, never internals. Under 500 characters each. Async work also specifies duplicate or retried delivery, timeouts, parallel runs and what stays visible after a failure.
   - `tasks.md`: checklist (`- [ ] 1.1 ...`) sized for one PR; every requirement has its own test task or names a scenario as untestable; each test task names its requirement `(R: <title>)`.
   - `tests-manual/NN-<feature>-tests.md` (format and numbering: `tests-manual/00-overview.md`): you decide which scenarios need a manual case, only those automation cannot cover (UI, device, visual, external); none needed, no file. Not part of the OpenSpec change folder.
   If the change is too big for one reviewable PR (about 12+ tasks), propose a split and, after the operator agrees, create sub-issues with `/add-issue` and one change per sub-issue.
4. Validate: `openspec validate <name> --strict`; fix every error and warning. Then a traceability check (the CLI does not do it; requirement to test only): requirements with no test task, tests mapping to no requirement, scenarios automation cannot cover with no manual case, requirements or tasks outside the issue (scope creep), issue DoD items covered by no requirement. Fix gaps; list what you could not.
5. Present for approval: change path, requirements (one line each), compatibility note, validate result, gaps, open questions. Ask open questions one at a time as plain chat text. When the operator approves, insert `Approved: YYYY-MM-DD` as the second line of `proposal.md`: that line is the approval marker other skills check. Any later edit to `proposal.md` or `specs/` removes it until re-approved; edits to `design.md` or `tasks.md` alone keep it and are listed in the run's report.

## Archive (`/spec archive <N>`)

Run after implementation, before the PR.

1. Every task in `tasks.md` is ticked; otherwise report and stop.
2. The diff (`git diff <base>...HEAD` plus uncommitted) satisfies every requirement and scenario and contains no behaviour outside them. Report each mismatch with `file:line` and stop.
3. `openspec archive <name> --yes`, then `git status --short -- openspec` and `git diff -- openspec/specs`. A new main-spec file has `Purpose: TBD`: replace it with one or two sentences and run `openspec validate --specs --strict`. List untracked files so they are committed.
