---
name: learn
description: Record a manually discovered mistake as a distilled lesson in LESSONS.md, or curate the file, through the librarian agent
argument-hint: "\"<what happened>\" | curate"
disable-model-invocation: true
---

Unless the argument is `curate`, spawn one `librarian` agent with: the description verbatim ($ARGUMENTS), the repo root path, where the mistake lives and how it was or should be fixed (from the conversation), and today's date.

The librarian applies its own filter and may reject the report: that is a valid outcome. Do not write `LESSONS.md` yourself and do not ask for approval. Counter bumps from other skills are batched into this run. Relay its decision: the recorded lesson (slug and rule), the bumped entry, or the rejection reason.

## `/learn curate`

Spawn one `librarian` agent in curation mode with the repo root and today's date. Put each proposal it returns to the operator one at a time as plain chat text; never promote or prune without approval. Apply an approved promotion through `coder` (`CLAUDE.md`, rules and skills are not the librarian's to edit), then tell the librarian to delete the entry; for an approved pruning, tell it to delete the entry. Report entries promoted, pruned and kept.
