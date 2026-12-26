---
name: add-issue
description: Create a GitHub issue in the current repo from a bug report, idea or finding
argument-hint: "<title or description>"
disable-model-invocation: true
---

Create one issue in the current repo: `gh repo view --json nameWithOwner -q .nameWithOwner`.

Input: $ARGUMENTS, plus the conversation context.

1. Gather: title (concise, specific), impact (who or what is affected), and, only when matching labels exist (`gh label list`), priority (Critical/High/Medium/Low) and effort (XS/S/M/L/XL: XS = under 10 lines, S = 1-2 files, M = 3-5 files, L = cross-cutting, XL = architecture). Ask only for what is missing. Read the code only as far as needed to write a precise Summary and DoD.
2. Body sections: Summary and Definition of Done (checklist of observable outcomes) only. Priority and effort are labels, never body text. Root cause is investigated once, in `/fix-issue`.
3. Create it:

   ```bash
   gh issue create --title "<title>" --body-file <tmp body file>
   ```

   Add `--label` only for labels that already exist in the repo (`gh label list`).
4. Report the issue URL. If the issue is a feature or behaviour change, suggest `/spec <N>` as the next step; do not write the spec here. Bugs and chores skip the spec.
