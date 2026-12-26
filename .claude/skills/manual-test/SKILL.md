---
name: manual-test
description: Write and run the manual test cases of a feature with the project's agent runner, recording a Result per case
argument-hint: "<feature or path of an existing tests-manual file>"
---

Format and rules: `tests-manual/00-overview.md` (read it first). Feature: $ARGUMENTS.

1. Context. Read `LESSONS.md`, the feature's OpenSpec change (`openspec/changes/<N>-*/specs/`, also under `archive/`) and the changed code. The runner and the environment setup (server, ports, accounts) come from the kit rules in `.claude/rules/forja/*.md`; if none names a runner, stop and ask. Never reset or seed data, touch production, or invent credentials without explicit approval in this session.
2. Cases. If the argument is an existing file, use it; otherwise create the file in the format of `00-overview.md`. Cases only for scenarios automation cannot cover (UI, device, visual, external).
3. Run each case yourself with the named runner (a human runs one only if the operator asks), in file order. Check the console or logs for errors on every screen. Stop at the first failure.
4. Failure: analyse (console, network, logs). Fix only genuine bugs of the feature under test, test-first: delegate to `coder` to add the failing automated test, then the fix; structural findings are reported, not patched. Run `/verify phase` on the touched code, re-run the failed case, continue once it passes.
5. Record the `**Result**` line of each case after running it, as `00-overview.md` defines.
6. Report: passed/failed per section, bugs fixed (`file:line`), findings left, the file path, and the processes you started and stopped. Never commit, push or deploy; stop only what you started.
