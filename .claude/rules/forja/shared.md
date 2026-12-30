# Visibility: shared

Collaborators can read this repository. Tracked files are visible to all of them.

## Private space

- Private space: `private/` (`memory/`, `notes/`) and `CLAUDE.local.md`. Neither is ever tracked or pushed.
- They are excluded in `.git/info/exclude`, never in `.gitignore`, so the repository does not reveal them.
- `/commit` never stages private content into tracked files. If a tracked file needs it, stop and report.
- Private content: progress notes, fees and tactics, remarks about people, local paths.

## Memory

- Project and reference memories go to `private/memory/`; format: the README in that directory.
- Facts collaborators may see are not memories: decisions go to the decision log (base rules, Decisions), code knowledge
  to the knowledge base, mistakes to `LESSONS.md`.

## Private branches

- `private/<topic>` branches are local only. Never push them.
- A pre-push guard (untracked, in `.git/hooks`) rejects any ref under `refs/heads/private/`. Hooks are not
  versioned: reinstall it after a fresh clone with `/forja:visibility`.
- Before committing, check the current branch.

## Other machines

- `private/` and `CLAUDE.local.md` do not come with a clone. Copy them to another machine with `rsync`.
