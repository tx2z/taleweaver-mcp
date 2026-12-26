---
name: verify
description: Run the quality gate, inline or through the verifier agent (full make verify, focused phase run, or the light gate for docs-only diffs)
argument-hint: "[phase <filter>]"
---

Arguments: $ARGUMENTS. The Makefile owns what each target runs; this skill never lists, changes, suppresses or weakens a check, and never fixes failures (fixes are separate work).

## Mode

- `phase <filter>`: focused tests during work on a branch: `make verify-phase FILTER="<filter>"`, bound 900 s.
- Docs-only: every changed file (on the branch since its base, plus uncommitted) sits under `docs/`, `openspec/` or `tests-manual/`, or is the root `README.md`, `LESSONS.md` or `CHANGELOG.md`. Any other file (Hugo content, `.claude/**`) is behaviour. An empty diff, or a run on `main`, is full mode. The gate is the light one: `make check`, bound 300 s. Accepted in place of the full gate for a docs-only diff.
- Full (default, no argument, any other diff): `make verify`, or `make verify-local` when the Makefile defines it and `git remote` is non-empty (no remote means no CI: the full `make verify`; the kit contract owns what CI runs), bound 1800 s. Run it once, last, after the final edit and before the commit that gets pushed.

## Run

Run exactly this command from the repo root:

```bash
perl -e 'alarm shift; exec @ARGV' <seconds> make <target> [FILTER="<filter>"]
```

A run expected to finish within about 120 s (e.g. `make check`) runs inline under its normal bound, output to `scratchpad/<name>.log`; show only PASS or `tail -40`. Spawn one `verifier` agent with the repo root and the command for a longer run, e2e, or a run in parallel with other work; it reports pass or fail and only the failing lines. A run that hits the bound is reported, never retried. If the Makefile has no such target, report "no gate yet" and stop.

## Report

One line: mode, command, pass or fail with the first failing gate and its lines, and the verified tree: the tree hash of the working tree as it was when the run started, taken read-only (it works with uncommitted changes):

```bash
export GIT_INDEX_FILE="$(mktemp -u)"
git ls-files -co --exclude-standard -z | git update-index --add --remove -z --stdin
git write-tree
rm -f "$GIT_INDEX_FILE"; unset GIT_INDEX_FILE
```

On a clean tree this equals `git rev-parse HEAD^{tree}`.

## Acceptance

A pass counts when its recorded tree equals `git rev-parse HEAD^{tree}` and `git status --porcelain` is empty, or when the only differences between the verified tree and `HEAD^{tree}` are under `docs/` or `.claude/kb-meta.json`. The chain /verify, /commit, /push satisfies this because the commit freezes the verified tree. Any edit after the run invalidates it. `/push` and `/fix-issue` apply this definition and do not restate it.
