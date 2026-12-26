#!/usr/bin/env bash
# SessionStart hook (startup|resume): fetches the current repository (read-only, bounded to 20 s, never fails the
# session) and prints plain-text lines of context:
#   - current branch and ahead/behind counts against its upstream; when behind, it tells Claude to propose a
#     fast-forward pull to the operator. Omitted on a detached HEAD or without an upstream.
#   - a knowledge base nudge from kb-status.sh (the owner of the freshness rules): run /init-kb when the project has
#     code but no knowledge base, run /update-kb when code changed since the last analysed commit. Omitted when fresh.
#   - the count of uncommitted files (tracked changes and untracked files). Omitted when the tree is clean.
#   - a warning when the project ships .githooks/pre-commit but it is not installed in the repository's hooks dir.
# Prints nothing outside a git repository.
set -u
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0

export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=5"
perl -e 'alarm shift; exec @ARGV' 20 git fetch --quiet >/dev/null 2>&1 || true

git_line() {
  local branch upstream counts behind ahead line
  branch="$(git branch --show-current 2>/dev/null)"
  [ -n "$branch" ] || return 0
  upstream="$(git rev-parse --abbrev-ref "$branch@{upstream}" 2>/dev/null)" || return 0
  counts="$(git rev-list --left-right --count "$upstream...$branch" 2>/dev/null)" || return 0
  behind="${counts%%[[:space:]]*}"
  ahead="${counts##*[[:space:]]}"
  line="Git: on branch $branch, $ahead ahead and $behind behind $upstream."
  if [ "$behind" -gt 0 ]; then
    line="$line Behind: propose \`git pull --ff-only\` to the operator, never pull unasked."
  fi
  echo "$line"
}

worktree_line() {
  local count
  count="$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
  [ "${count:-0}" -gt 0 ] || return 0
  echo "Working tree: $count uncommitted files left from earlier work; mention them to the operator before starting."
}

hook_line() {
  local hook
  [ -f .githooks/pre-commit ] || return 0
  hook="$(git rev-parse --git-path hooks/pre-commit 2>/dev/null)" || return 0
  [ -e "$hook" ] && return 0
  echo "The pre-commit hook is not installed: commits skip the checks. Propose \`make hooks\` to the operator."
}

kb_line() {
  local state
  state="$(perl -e 'alarm shift; exec @ARGV' 10 "$(dirname "$0")/kb-status.sh" 2>/dev/null)" || return 0
  case "$(printf '%s\n' "$state" | sed -n 1p)" in
    uninitialised) echo "Knowledge base not initialised: once the first feature has landed, run /init-kb." ;;
    stale*) echo "Knowledge base has $(printf '%s\n' "$state" | sed -n 1p | cut -d' ' -f2) stale page(s): run /update-kb before /push." ;;
  esac
}

git_line
worktree_line
hook_line
kb_line
exit 0
