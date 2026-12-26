# Manual tests

Cases that automated tests do not cover, run by the agent with the runner named in the project's kit rules (`.claude/rules/forja/*.md`). A human runs a case only when the operator asks.

`/spec` decides which scenarios of an OpenSpec change need a manual case: only those automation cannot cover (UI, device, visual, external), not one case per scenario. The cases go in one tests file, written with the spec and run by `/manual-test`. `make manual-check` (part of `make verify`) fails when a changed tests file has a case without `**Result**: Passed`.

## File naming

`NN-<feature>-tests.md`, `NN` the next free two-digit number (this file is `00`).

## File structure

```markdown
# <Feature> tests

## Test environment
How to start it, URLs or ports, accounts, data needed.

## Happy path
### Case 1: <scenario>

## Unhappy path

## Corner cases

## Edge cases

## Cleanup
Steps to leave the environment as found.
```

Sections are optional: omit an empty one.

## Case format

```markdown
### Case N: <scenario>

**Preconditions**: state required before the steps.

**Steps**:
1. ...

**Expected**: what must be observable, including no console or log errors.

**Scenario**: <openspec scenario id>

**Result**: Passed
```

- `Scenario` is the OpenSpec scenario id the case covers; omit it only for a case with no scenario.
- `/spec` writes the cases without a `**Result**` line; `/manual-test` adds it.
- The `**Result**` line is last, written after the case ran: `Passed` or `Failed`. A case without it counts as not passed.

## Running

- Cases run in file order; the run stops at the first failure.
- A failure is analysed and fixed test-first if it is a genuine bug of the feature; then the case is re-run before continuing.
- Never reset or seed data, touch production or invent credentials without the operator's approval.
