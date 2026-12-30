# Visibility: public

Loaded together with shared.md; additionally:

- The repository is, or will be, public.
- No personal data or local paths in tracked files: no names, emails, home directories, machine names.
- Before every push that changes public content, scan the diff for secrets and personal data. A hit blocks the
  push; report it to the operator.
- Keep `LICENSE` and `README.md` current with the project.
- Contributions arrive as pull requests only. Never push to `main`.
- Flipping the repository to public, and any history rewrite, is operator-only.
