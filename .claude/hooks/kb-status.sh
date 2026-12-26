#!/usr/bin/env bash
# Knowledge base freshness, the single owner of the computation (used by session-start.sh and `make kb-check`).
# Runs from the git top level of $CLAUDE_PROJECT_DIR (default: the current directory) and prints one state line,
# then details, on stdout. Always exits 0 except outside a git repository (exit 2, no output).
#
#   none                     no .claude/kb-meta.json and no code yet
#   uninitialised            no .claude/kb-meta.json but the project has code
#   invalid <reason>         kb-meta.json unreadable, or lastCommitAnalyzed is not a commit of this repository
#   ok                       no mapping is stale
#   stale <N>                N pages are stale; one line per page follows, pages and paths sorted:
#                            docs/kb/<page>: <path> <path> ...
#
# Over the range lastCommitAnalyzed..HEAD, a mapping {glob, page} of kb-meta.json is fine when no commit touches
# the glob, or when the newest commit touching docs/kb/<page> is the newest commit touching the glob or a
# descendant of it. Otherwise its page is stale and the listed paths are those of the glob changed in the range.
# A page with several mappings is stale when any of them is stale.
#
# "Has code": at least one commit touches a path outside docs/, .claude/, .githooks/, .github/, tests-manual/,
# openspec/, the root Makefile and root dotfiles and markdown files (what a freshly composed project holds).
# A glob is evaluated by git as a `:(glob)` pathspec. Only committed changes count.
set -u
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 2
top="$(git rev-parse --show-toplevel 2>/dev/null)" && cd "$top" || exit 2

meta=.claude/kb-meta.json
if [ ! -f "$meta" ]; then
  if [ -n "$(git rev-list --max-count=1 HEAD -- . ':(exclude)docs' ':(exclude).claude' ':(exclude)tests-manual' \
      ':(exclude)openspec' ':(exclude).githooks' ':(exclude).github' ':(exclude)Makefile' ':(exclude,glob)*.md' ':(exclude,glob).*' 2>/dev/null)" ]; then
    echo uninitialised
  else
    echo none
  fi
  exit 0
fi

parsed="$(perl -MJSON::PP -e '
  local $/; my $m = decode_json(<STDIN>);
  print $m->{lastCommitAnalyzed} // "", "\n";
  print "$_->{glob}\t$_->{page}\n" for grep { defined $_->{glob} && length $_->{glob} && defined $_->{page} && length $_->{page} } @{ $m->{mappings} // [] };
' < "$meta" 2>/dev/null)" || { echo "invalid $meta is not valid JSON"; exit 0; }

last="$(printf '%s\n' "$parsed" | sed -n 1p)"
if [ -z "$last" ] || ! git cat-file -e "$last^{commit}" 2>/dev/null; then
  echo "invalid lastCommitAnalyzed '${last}' is not a commit of this repository"
  exit 0
fi

stale=""
while IFS=$'\t' read -r glob page; do
  [ -n "$glob" ] || continue
  code="$(git rev-list --max-count=1 "$last..HEAD" -- ":(glob)$glob")"
  [ -n "$code" ] || continue
  pagec="$(git rev-list --max-count=1 "$last..HEAD" -- "docs/kb/$page")"
  if [ -n "$pagec" ] && git merge-base --is-ancestor "$code" "$pagec"; then continue; fi
  stale+="$(git diff --name-only "$last" HEAD -- ":(glob)$glob" | sed "s|^|docs/kb/$page	|")"$'\n'
done < <(printf '%s\n' "$parsed" | sed 1d)

if [ -z "${stale//$'\n'/}" ]; then echo ok; exit 0; fi
printf '%s' "$stale" | sed '/^$/d' | LC_ALL=C sort -u | awk -F'\t' '
  $1 != page { if (page != "") lines[n++] = line; page = $1; line = $1 ":" }
  { line = line " " $2 }
  END { lines[n++] = line; print "stale " n; for (i = 0; i < n; i++) print lines[i] }'
