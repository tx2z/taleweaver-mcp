---
name: commit
description: Commit the current changes as logical, signed, Conventional Commits, inline for a small reviewed diff or through the committer agent
disable-model-invocation: true
---

Invoking this skill is the approval to commit. It never pushes.

1. `git branch --show-current` and `git status --short`. Note any path that must stay uncommitted. Nothing changed: stop. On `main` with changes: the orchestrator creates and names the branch before committing (`git switch -c <type>/<area>-<desc>` from `main`) and commits there; never commit on `main`.
2. Small diff: one logical change already reviewed in this conversation (about 5 files or fewer): the orchestrator commits inline under the Git rules of `.claude/rules/forja/base.md` (explicit-path staging, signed, attribution lines).
3. Larger or mixed tree: spawn one `committer` agent and give it:
   - the absolute repo path and the paths to leave out;
   - why the work was done (the intent it cannot infer from the diff). Do not tell it how to group files: it reads the diffs and owns the grouping;
   - the attribution lines for this orchestrator session, per the Attribution rule of `.claude/rules/forja/base.md` §Git.
4. LESSONS: the orchestrator checks the diff against `LESSONS.md` before committing (inline or via `committer`), unless `/sweep` ran on the same tree. A violation of a few lines is fixed inline; a larger one goes to `coder`. A counter bump is batched into the `/sweep` or `/learn` librarian run of this session; if none follows, one `librarian` spawn at the end of `/commit`. A false positive proceeds and is noted in the report.
5. Report the commits created, the branch created, anything refused, and violations proceeded past.

A signing failure stops the run and is reported.
