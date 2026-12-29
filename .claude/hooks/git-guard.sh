#!/usr/bin/env bash
# PreToolUse hook for the Bash tool. Reads the hook JSON on stdin; exit 2 with a message on stderr blocks the
# command, exit 0 lets it run. Blocks:
#   - an unparseable command, an unexpected crash or a bad payload that mentions git or gh (fails closed)
#   - git/gh reached indirectly: bash|sh|zsh -c, eval, xargs, command, env, sudo and similar wrappers, function and
#     coproc bodies are checked like any command, a variable or substitution that yields git/gh as the command word
#   - --no-verify (any unique prefix) on any git command, commit -n, commit --amend, git -c|--config-env or git config
#     writes to core.hooksPath, alias.*, include.path, includeIf.*, push.default, remote.*.push|mirror|url|pushurl
#   - git remote add|set-url|rename|remove
#   - git push other than: [-u|--set-upstream] origin <current-branch>, [-u] origin HEAD, bare push, push origin
#     (current branch not main, master or private/*)
#   - git tag create/delete (listing is allowed)
#   - on main/master (or when the branch or directory is unknown): commit, merge, cherry-pick, revert, pull without
#     --ff-only; in a repository without remotes, "merge --no-ff <branch>" is allowed
#   - everywhere: pull --rebase, rebase, reset --hard, clean -f, branch -D/-f, checkout -f / checkout .,
#     switch -f, restore . / restore -W -s, stash drop|clear, update-ref, filter-branch, filter-repo, add -f|-A|--all|.
#   - gh pr merge, release create|delete|edit|upload, repo create|edit|delete|rename|archive|sync, workflow
#     run|enable|disable, extension install|upgrade, secret, variable, alias, api with a non-GET method or a body option
#   - operator-only commands, also behind npx|npm exec|npm x|pnpm exec|pnpm dlx|bun x|bunx|yarn|corepack|env|sudo|timeout|
#     nice|xargs|direnv exec style wrappers and inside the command string of npx|npm exec|pnpm exec -c, env -S and sh -c: make with a
#     deploy target, make with VAR=value arguments other than FILTER=, ARGS= and SIM=, wrangler deploy|secret, every
#     firebase|firebase-tools subcommand except those of FIREBASE_ALLOWED (an allowlist), gcloud commands of GCLOUD_BLOCKED
#     (tokens, keys, secrets), any command naming a cloud credential store (CREDENTIAL_STORES, best effort), op
#     read|run|inject|item get|document get, playwright test -u|--update-snapshots, cargo insta accept|review (or any cargo
#     insta --accept|--review|--force-update-snapshots), INSTA_UPDATE=always|new|unseen and INSTA_FORCE_PASS= in a command's
#     environment; the values of the wrappers' options are skipped, and node running firebase-tools' firebase.js counts as
#     firebase
# A perl time limit (perl -e '<script containing "exec @ARGV">' <seconds>) is dropped: the command behind it is checked as if it stood alone.
# Long options are matched by unique prefix, as git itself accepts them. Heredoc bodies are not scanned; # comments
# are skipped. Substitutions $(...) and backticks are checked as commands of their own.
# The repository a git command acts on is resolved from git -C <dir>, a preceding "cd <dir>" segment, the hook's
# "cwd" field, then $CLAUDE_PROJECT_DIR. A git checkout/switch earlier in the same command changes the branch seen
# by later segments.
# Accepted limits: scripts and Make targets (including $(MAKE) inside them), interpreter -c/-e strings for the
# operator-only commands (git/gh inside them are still blocked), shell aliases/functions defined in earlier
# calls, earlier export GIT_*, non-git tools writing .git/, other spellings of the perl time limit.
PROG="$(cat <<'PY'
import json, os, re, subprocess, sys

PROTECTED = ("main", "master")
GIT_WORD = re.compile(r"(?<![\w.-])(git|gh)(?![\w.-])")
ASSIGN = re.compile(r"^[A-Za-z_]\w*=")
REDIRECT = re.compile(r"^(\d*|&)(>>|>&|>\||&>|[<>])")
TRAILING_REDIRECT = re.compile(r"^(\d*|&)>>?(&\d+|/dev/null)$")
HEREDOC = re.compile(r"(?<!<)<<(-?)\s*(?:'([^']+)'|\"([^\"]+)\"|\\?([\w.-]+))")
PROTECTED_KEY = re.compile(r"^(core\.hookspath|alias\..*|include\.path|includeif\..*|push\.default"
                           r"|remote\..*\.(push|mirror|url|pushurl))$", re.I)
KEYWORDS = {"!", "{", "if", "then", "else", "elif", "do", "while", "until"}
SHELLS = {"bash", "sh", "zsh", "dash", "ksh"}
STRING_WRAPPERS = SHELLS | {"eval", "script", "watch", "parallel", "flock"}
WRAPPERS = STRING_WRAPPERS | {"command", "builtin", "xargs", "env", "exec", "nohup", "nice", "time", "timeout", "sudo",
                              "find", "stdbuf", "setsid", "caffeinate", "unbuffer", "doas", "ionice"}
GLOBAL_VALUE = ("--git-dir", "--work-tree", "--namespace", "--config-env", "--attr-source", "--exec-path",
                "--super-prefix")
GLOBAL_REDIRECTING = ("--git-dir", "--work-tree", "--namespace", "--exec-path", "--super-prefix")
GLOBAL_FLAGS = {"--no-pager", "--paginate", "--bare", "--no-replace-objects", "--literal-pathspecs",
                "--glob-pathspecs", "--noglob-pathspecs", "--icase-pathspecs", "--no-optional-locks",
                "--no-lazy-fetch", "--no-advice", "--version", "--help", "--html-path", "--man-path", "--info-path"}
CURRENT_BRANCH = ("git branch --show-current", "git rev-parse --abbrev-ref HEAD")
INDIRECT = "run git/gh directly so the guard can check it."
OPERATOR = "it is operator-only. Hand the operator the exact command to run with the ! prefix."
UNPARSEABLE = "could not parse the command; run git/gh commands one per line, plainly."


def skip_bodies(text, pos, pending):
    for delimiter, dash in pending:
        while True:
            if pos >= len(text):
                raise ValueError("unterminated heredoc")
            end = text.find("\n", pos)
            end = len(text) if end < 0 else end
            line = text[pos:end]
            pos = min(end + 1, len(text))
            if (line.lstrip("\t") if dash else line) == delimiter:
                break
    return pos


def heredoc_at(text, i):
    m = HEREDOC.match(text, i) if text.startswith("<<", i) else None
    return (m, (m.group(2) or m.group(3) or m.group(4), m.group(1) == "-")) if m else (None, None)


def matching(text, i):
    start, depth, quote, pending = i, 1, None, []
    while i < len(text):
        c = text[i]
        if c == "\\" and quote != "'":
            i += 2
            continue
        if quote:
            quote = None if c == quote else quote
        elif c in "'\"":
            quote = c
        elif c == "#" and (i == start or text[i - 1] in " \t\n;&|("):
            i = text.find("\n", i)
            i = len(text) if i < 0 else i
            continue
        elif c == "\n":
            i = skip_bodies(text, i + 1, pending)
            pending = []
            continue
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                return i
        else:
            m, entry = heredoc_at(text, i)
            if m:
                pending.append(entry)
                i = m.end()
                continue
        i += 1
    raise ValueError("unterminated substitution")


def substitute(inner, out):
    """Parse a substitution body as its own scope; return the placeholder that stands for it in a word."""
    out.append("(")
    parse(inner, out)
    out.append(")")
    if " ".join(inner.split()) in CURRENT_BRANCH:
        return "$(branch)"
    return "$(git)" if GIT_WORD.search(inner) else "$()"


def parse(text, out):
    """Append the token list of every simple command in text, plus "(" and ")" scope markers; raise ValueError when
    unparseable."""
    tokens, word, quote, pending, i = [], None, None, [], 0

    def end_word():
        nonlocal word
        if word is not None:
            tokens.append(word)
            word = None

    def end_segment():
        end_word()
        if tokens:
            out.append(list(tokens))
            tokens.clear()

    while i < len(text):
        c, nxt = text[i], text[i + 1:i + 2]
        if quote == "'":
            quote = None if c == "'" else quote
            word = word + c if quote else word
            i += 1
        elif c == "\\":
            word = word if nxt == "\n" else (word or "") + nxt
            i += 2
        elif c == "`":
            j = text.find("`", i + 1)
            if j < 0:
                raise ValueError("unterminated backtick")
            word, i = (word or "") + substitute(text[i + 1:j], out), j + 1
        elif nxt == "(" and (c == "$" or (c in "<>" and quote is None)):
            j = matching(text, i + 2)
            word, i = (word or "") + substitute(text[i + 2:j], out), j + 1
        elif quote == '"':
            quote = None if c == '"' else quote
            word = word + c if quote else word
            i += 1
        elif c in "'\"":
            quote, word, i = c, word or "", i + 1
        elif c == "#" and word is None:
            i = text.find("\n", i)
            i = len(text) if i < 0 else i
        else:
            m, entry = heredoc_at(text, i)
            if m:
                pending.append(entry)
                i = m.end()
            elif c == "\n":
                end_segment()
                i = skip_bodies(text, i + 1, pending)
                pending = []
            elif c in " \t\r":
                end_word()
                i += 1
            elif c in ";()":
                end_segment()
                if c != ";":
                    out.append(c)
                i += 1
            elif c == "|":
                end_segment()
                i += 2 if nxt in ("|", "&") else 1
            elif c == "&" and nxt == "&":
                end_segment()
                i += 2
            elif c == "&" and not (nxt == ">" or text[i - 1:i] in ("<", ">")):
                end_segment()
                i += 1
            else:
                word = (word or "") + c
                i += 1
    if quote:
        raise ValueError("unterminated quote")
    end_segment()


def current_branch(directory):
    try:
        out = subprocess.run(["git", "-C", directory, "symbolic-ref", "--short", "-q", "HEAD"],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return ""
    return out.stdout.strip() if out.returncode == 0 else ""


def literal(text):
    return "$" not in text and "`" not in text


def resolve(base, path):
    """Return the directory path points to, or None when it cannot be known."""
    if not literal(path) or path == "-":
        return None
    path = os.path.expanduser(path)
    return os.path.join(base, path) if base else path if os.path.isabs(path) else None


def is_git(text):
    return os.path.basename(text) in ("git", "gh") or text.endswith("$(git)")


def option_name(arg):
    return arg.split("=")[0]


def has_long(opts, name, minimum=4):
    return any(o.startswith("--") and len(option_name(o)) >= minimum and name.startswith(option_name(o)) for o in opts)


COMMIT_VALUE_SHORT, COMMIT_VALUE_LONG = "mFCct", ("--message", "--file", "--author", "--date", "--template",
    "--reuse-message", "--reedit-message", "--fixup", "--squash", "--cleanup")
TAG_LISTING = ("--list", "--contains", "--no-contains", "--sort", "--points-at", "--merged", "--no-merged",
               "--format", "--column", "--no-column", "--verify")


def split_args(sub, args):
    """Return (options, positionals); options end at "--" and commit option values are skipped."""
    opts, pos, skip, paths = [], [], False, False
    for a in args:
        if skip:
            skip = False
        elif paths:
            pos.append(a)
        elif a == "--":
            paths = True
        elif a.startswith("--"):
            opts.append(a)
            skip = sub == "commit" and "=" not in a and any(
                v.startswith(a) for v in COMMIT_VALUE_LONG) and len(a) >= 4
        elif a.startswith("-") and len(a) > 1:
            opts.append(a)
            if sub == "commit":
                for k, ch in enumerate(a[1:]):
                    if ch in COMMIT_VALUE_SHORT:
                        skip = k == len(a) - 2
                        opts[-1] = a[:k + 2]
                        break
        else:
            pos.append(a)
    return opts, pos


def letters(opts):
    return set("".join(o[1:] for o in opts if not o.startswith("--")))


PUSH_MESSAGE = ("git push is limited to 'git push [-u] origin <current-branch>' on a branch that is not main, "
                "master or private/*; force, delete, tags, other remotes or refspecs are operator-only. "
                "Publish the branch with /push.")


def check_push(args, branch):
    opts, pos = split_args("push", args)
    if any(o not in ("-u",) and not (o.startswith("--") and "=" not in o and len(o) >= 5
                                      and "--set-upstream".startswith(o)) for o in opts):
        return PUSH_MESSAGE
    if not branch or branch in PROTECTED or branch.startswith("private/") or len(pos) > 2:
        return PUSH_MESSAGE
    if pos and pos[0] != "origin":
        return PUSH_MESSAGE
    if len(pos) == 2 and pos[1] not in (branch, "HEAD", "$(branch)"):
        return PUSH_MESSAGE
    return None


def has_remote(directory):
    try:
        out = subprocess.run(["git", "-C", directory, "remote"], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return True
    return out.returncode != 0 or bool(out.stdout.strip())


def local_merge(sub, opts, pos, repo_dir, redirected):
    """True for "git merge --no-ff <branch>" in a repository without remotes, not redirected by --git-dir or
    --work-tree."""
    return (sub == "merge" and opts == ["--no-ff"] and len(pos) == 1 and literal(pos[0]) and not redirected
            and not pos[0].startswith("-") and bool(repo_dir) and not has_remote(repo_dir))


def check_git(args, st, env):
    repo_dir, redirected = st["dir"], False
    while args and args[0].startswith("-"):
        arg = args[0]
        name, eq, value = arg.partition("=")
        if arg in ("-C", "-c") or name in GLOBAL_VALUE:
            if arg.startswith("--") and eq:
                args = args[1:]
            elif len(args) > 1:
                value, args = args[1], args[2:]
            else:
                return UNPARSEABLE
            key = value.split("=")[0]
            if name in ("-c", "--config-env") and PROTECTED_KEY.match(key):
                return ("git " + name + " " + key + " was blocked: it replaces the hooks, an alias, or where "
                        "pushes go, which the guard cannot see.")
            if name == "-C":
                repo_dir = resolve(repo_dir, value)
            elif name in GLOBAL_REDIRECTING:
                redirected = True
        elif arg.startswith("--") and not eq and arg not in GLOBAL_FLAGS:
            return UNPARSEABLE
        else:
            args = args[1:]
    if not args:
        return None
    if any(re.match(r"GIT_(CONFIG|DIR|WORK_TREE|EXEC_PATH|ALTERNATE)", e) for e in env):
        return "Overriding git's config, directories or exec path through the environment was blocked."
    sub, rest = args[0], args[1:]
    opts, pos = split_args(sub, rest)
    short = letters(opts)
    branch = st["branch"]
    if redirected or branch is None and repo_dir is None:
        branch = "main"
    elif branch is None:
        branch = current_branch(repo_dir)
    on_main = branch in PROTECTED
    destructive = ("The git command \"" + sub + "\" was blocked: it discards or rewrites work and cannot be undone. "
                   "Ask the operator to run it themselves if it is really needed.")
    if has_long(opts, "--no-verify"):
        return "--no-verify was blocked: it skips the quality checks. Fix what the checks report instead."
    if sub == "push":
        return check_push(rest, branch)
    if sub == "commit":
        if "n" in short:
            return "commit -n (--no-verify) was blocked: it skips the quality checks. Fix what the checks report instead."
        if has_long(opts, "--amend"):
            return destructive
    if sub in ("commit", "merge", "cherry-pick", "revert") and on_main and not local_merge(sub, opts, pos, repo_dir, redirected) and not (
            sub != "commit" and len(rest) == 1 and (has_long(rest, "--abort") or has_long(rest, "--quit"))):
        return "git " + sub + " on main was blocked: main only receives reviewed pull requests. Switch to a feature branch first (/fix-issue creates one for an issue)."
    if sub == "pull":
        if "r" in short or has_long(opts, "--rebase"):
            return destructive
        ff_only = any(option_name(o) != "--ff" and has_long([o], "--ff-only") for o in opts)
        if on_main and not ff_only:
            return "git pull on main was blocked without --ff-only: use git pull --ff-only, and report if it cannot fast-forward."
    if sub == "tag" and (pos or opts):
        listing = bool(short & set("lnv")) or any(has_long(opts, o) for o in TAG_LISTING)
        mutating = short & set("asufdmF") or any(has_long(opts, o) for o in (
            "--annotate", "--sign", "--local-user", "--force", "--delete", "--message", "--file"))
        if not listing or mutating:
            return "git tag was blocked: tags are operator-only. Ask the operator to create or delete the tag."
    dot = any(p in (".", "./", ":/") for p in pos)
    if sub == "add":
        if "f" in short or has_long(opts, "--force"):
            return "git add --force was blocked: it stages files the project deliberately ignores (private notes, secrets, build output)."
        if "A" in short or has_long(opts, "--all") or dot:
            return "git add -A, --all and . were blocked: stage by explicit path."
    if sub == "remote" and pos[:1] in (["add"], ["set-url"], ["rename"], ["remove"], ["rm"]):
        return "git remote " + pos[0] + " was blocked: it changes where pushes go. Ask the operator to run it."
    if sub == "config":
        keys = [p for p in pos if PROTECTED_KEY.match(p)]
        writing = len(pos) >= 2 and pos[0] not in ("get", "list") or any(
            has_long(opts, o) for o in ("--add", "--unset", "--unset-all", "--replace-all", "--edit", "--rename-section"))
        if keys and writing or "e" in short:
            return "git config of hooks, aliases, includes or push/remote settings was blocked: it hides commands from the guard or redirects pushes."
    blocked = (
        (sub == "reset" and has_long(opts, "--hard"))
        or (sub == "clean" and ("f" in short or has_long(opts, "--force")))
        or (sub == "branch" and ("D" in short or "f" in short or has_long(opts, "--force")))
        or (sub in ("checkout", "switch") and ("f" in short or has_long(opts, "--force") or has_long(opts, "--discard-changes")))
        or (sub == "checkout" and dot)
        or (sub == "restore" and (dot or (("W" in short or has_long(opts, "--worktree")) and ("s" in short or has_long(opts, "--source")))) and not (
            ("S" in short or has_long(opts, "--staged")) and not ("W" in short or has_long(opts, "--worktree"))))
        or (sub == "stash" and pos[:1] in (["drop"], ["clear"]))
        or sub in ("rebase", "update-ref", "filter-branch", "filter-repo")
    )
    if blocked:
        return destructive
    if sub in ("checkout", "switch") and "--" not in rest:
        created = short & set("bBcC") and pos and literal(pos[0])
        st["branch"] = pos[0] if created else "main"
    return None


def check_gh(args):
    values, pos, i = ("-R", "--repo", "-X", "--method", "-H", "--header", "-q", "--jq", "-t", "--template"), [], 0
    while i < len(args):
        a = args[i]
        if a in values:
            i += 1
        elif not a.startswith("-"):
            pos.append(a)
        i += 1
    first, second = (pos + ["", ""])[:2]
    blocked = (
        (first, second) == ("pr", "merge")
        or (first == "release" and second in ("create", "delete", "edit", "upload", "delete-asset"))
        or (first == "repo" and second in ("create", "edit", "delete", "rename", "archive", "unarchive", "sync"))
        or (first == "workflow" and second in ("run", "enable", "disable"))
        or (first in ("extension", "extensions", "ext") and second in ("install", "upgrade"))
        or first in ("secret", "variable", "alias")
    )
    if first == "api":
        for k, a in enumerate(args):
            method = args[k + 1] if a in ("-X", "--method") and k + 1 < len(args) else (
                a.split("=", 1)[1] if a.startswith("--method=") else a[2:] if a.startswith("-X") else "")
            body = a in ("--field", "--raw-field", "--input") or a.split("=")[0] in ("--field", "--raw-field", "--input")
            for ch in (a[1:] if a.startswith("-") and not a.startswith("--") else ""):
                if ch in "qHtXpR":
                    break
                body = body or ch in "fF"
            blocked = blocked or (method != "" and method.upper() != "GET") or body
    return "gh " + " ".join(pos[:2]) + " was blocked: " + OPERATOR if blocked else None


PREFIXES = WRAPPERS | {"npx", "pnpm", "yarn", "npm", "bun", "bunx", "dlx", "x", "corepack"}
MAKE_FREE_VARS = ("FILTER", "ARGS", "SIM")
INSTA_ENV = re.compile(r"^(INSTA_UPDATE=(always|new|unseen)|INSTA_FORCE_PASS=.*)$")
INSTA_FLAGS = ("--accept", "--review", "--force-update-snapshots")
FIREBASE_VALUES = ("-P", "--project", "--account", "-c", "--config", "--token")
GCLOUD_VALUES = ("--account", "--project", "--configuration", "--impersonate-service-account", "--format",
                 "--billing-project", "--verbosity", "--flags-file", "--trace-token", "--access-token-file")
VALUE_OPTIONS = {"make": ("-C", "-f", "-I", "-o", "-W", "--directory", "--file", "--include-dir", "--old-file",
                          "--what-if", "--assume-old", "--new-file"),
                 "op": ("--account", "--session", "--config", "--cache", "--format", "--iconurl"),
                 "firebase": FIREBASE_VALUES, "firebase-tools": FIREBASE_VALUES, "gcloud": GCLOUD_VALUES}
WRAPPER_VALUES = {"pnpm": ("-C", "--dir", "--filter", "-F"),
                  "npm": ("-p", "--package", "--prefix", "-w", "--workspace"),
                  "npx": ("-p", "--package", "--prefix", "-w", "--workspace"),
                  "yarn": ("--cwd",),
                  "env": ("-u", "--unset", "-C", "--chdir"),
                  "sudo": ("-u", "--user", "-g", "--group", "-C", "--close-from", "-D", "--chdir"),
                  "timeout": ("-s", "--signal", "-k", "--kill-after"),
                  "nice": ("-n", "--adjustment")}
CALL_OPTIONS = ("-c", "--call")
SHELL_MODE_OPTIONS = ("-c", "--shell-mode")
SHELL_COMMAND_FLAG = re.compile(r"^-[A-Za-z]*c[A-Za-z]*$")
PERL_SCRIPT_FLAG = re.compile(r"^-[A-Za-z]*e$")
DURATION = re.compile(r"^\d+(\.\d+)?[smhd]?$")
FIREBASE_ALLOWED = {"emulators:start", "login:list", "target:apply", "help"}
FIREBASE_JS = re.compile(r"(^|/)firebase-tools/lib/bin/firebase\.js$")
GCLOUD_BLOCKED = (["auth", "print-access-token"], ["auth", "print-identity-token"],
                  ["auth", "application-default", "print-access-token"], ["config", "config-helper"],
                  ["iam", "service-accounts", "keys", "create"], ["secrets", "versions", "access"])
CREDENTIAL_STORES = (".gcloud/", "configstore/firebase-tools.json", ".config/gcloud/")


def contains_sequence(words, sequence):
    return any(words[i:i + len(sequence)] == sequence for i in range(len(words)))


def operator_only(words, env):
    """Return the block message for a make/wrangler/firebase/op/playwright/cargo-insta command (words start at the command
    word, wrappers already removed) or an INSTA_* environment assignment; None when the command is allowed."""
    if any(INSTA_ENV.match(e) for e in env):
        return "INSTA_UPDATE=always|new|unseen and INSTA_FORCE_PASS accept snapshots without review; " + OPERATOR
    if not words:
        return None
    name, args = re.sub(r"@[^/]*$", "", os.path.basename(words[0])), words[1:]
    if name == "node":
        script = next((k for k, a in enumerate(args) if FIREBASE_JS.search(a)), None)
        if script is not None:
            return operator_only(["firebase"] + args[script + 1:], env)
    pos, skip = [], False
    for a in args:
        if skip:
            skip = False
        elif a.startswith("-") or a.startswith("+") and name == "cargo":
            skip = a in VALUE_OPTIONS.get(name, ())
        elif name == "make" and ASSIGN.match(a):
            if a.split("=")[0] not in MAKE_FREE_VARS:
                return "make with " + a.split("=")[0] + "= was blocked: only FILTER=, ARGS= and SIM= may be passed; " + OPERATOR
        else:
            pos.append(a)
    first, second = (pos + ["", ""])[:2]
    if name == "make" and "deploy" in pos:
        return "make deploy was blocked: " + OPERATOR
    if name == "wrangler" and first in ("deploy", "secret"):
        return "wrangler " + first + " was blocked: " + OPERATOR
    if name in ("firebase", "firebase-tools") and first and first not in FIREBASE_ALLOWED:
        return "firebase " + first + " was blocked: " + OPERATOR
    if name == "gcloud":
        blocked = next((c for c in GCLOUD_BLOCKED if contains_sequence(pos, c)), None)
        if blocked:
            return "gcloud " + " ".join(blocked) + " prints a token, mints a key or reads a secret and was blocked: " + OPERATOR
    if name == "op" and (first in ("read", "run", "inject") or first in ("item", "document") and second == "get"):
        return "op " + " ".join(pos[:2]) + " reads secrets and was blocked: " + OPERATOR
    if name == "playwright" and first == "test" and any(a == "-u" or a.startswith("--update-snapshots") for a in args):
        return "playwright test --update-snapshots was blocked: " + OPERATOR
    if name == "cargo" and first == "insta" and (second in ("accept", "review") or any(a in INSTA_FLAGS for a in args)):
        return "cargo insta accepting or reviewing snapshots was blocked: " + OPERATOR
    return None


def check_string(text, st):
    """Check every command of a shell string a wrapper runs; return the first block message."""
    parts = []
    try:
        parse(text, parts)
    except ValueError:
        return None
    for item in parts:
        if isinstance(item, list):
            message = check_segment(item, dict(st), text)
            if message:
                return message
    return None


def split_string(words):
    """Return (string, consumed words) for the env -S / --split-string option at the front of words, else None."""
    word = words[0]
    if word in ("-S", "--split-string"):
        return (words[1] if len(words) > 1 else ""), 2
    if word.startswith("--split-string="):
        return word.split("=", 1)[1], 1
    if word.startswith("-S") and not word.startswith("--"):
        return word[2:], 1
    return None


def time_limit(words):
    """Return how many words at the front of words are perl -e '<script containing "exec @ARGV">' <seconds>, else 0. The seconds count
    only when the script shifts them off its arguments."""
    if len(words) < 3 or os.path.basename(words[0]) != "perl" or not PERL_SCRIPT_FLAG.match(words[1]) or "exec @ARGV" not in words[2]:
        return 0
    return 4 if "shift" in words[2] else 3


def unwrap(words, env, st):
    """Strip the wrappers and their options from the front of words; return (words, env, message) where message is the
    block message of a command string met on the way (-c, env -S) or None."""
    wrapper, shell_mode = os.path.basename(words[0]), False
    while words:
        word = words[0]
        base = os.path.basename(word)
        name, eq, value = word.partition("=")
        if ASSIGN.match(word):
            env.append(word)
        elif base == "direnv" and words[1:2] == ["exec"]:
            words = words[2:]
        elif time_limit(words):
            words = words[time_limit(words):]
            continue
        elif base in PREFIXES:
            wrapper = base if base in WRAPPER_VALUES or base in SHELLS else wrapper
        elif wrapper == "yarn" and word == "workspace":
            words = words[1:]
        elif not word.startswith("-"):
            if shell_mode:
                return [], env, check_string(word, st)
            if not DURATION.match(word):
                break
        elif wrapper in SHELLS and SHELL_COMMAND_FLAG.match(word) and len(words) > 1:
            return [], env, check_string(words[1], st)
        elif wrapper in ("npm", "npx") and name in CALL_OPTIONS:
            command_string = value if eq else words[1] if len(words) > 1 else ""
            words = words[1:] if eq else words[2:]
            message = check_string(command_string, st)
            if message:
                return words, env, message
            continue
        elif wrapper == "pnpm" and word in SHELL_MODE_OPTIONS:
            shell_mode = True
        elif wrapper == "env" and split_string(words):
            command_string, consumed = split_string(words)
            parts = []
            try:
                parse(command_string, parts)
            except ValueError:
                return words[consumed:], env, None
            lists = [p for p in parts if isinstance(p, list)]
            if len(lists) != 1:
                return [], env, check_string(command_string, st)
            words = lists[0] + words[consumed:]
            continue
        elif word in WRAPPER_VALUES.get(wrapper, ()):
            words = words[1:]
        words = words[1:]
    return words, env, None


def check_segment(tokens, st, raw):
    env, i = [], 0
    while i < len(tokens):
        t, redirect = tokens[i], REDIRECT.match(tokens[i])
        if ASSIGN.match(t):
            name, value = t.split("=", 1)
            env.append(t)
            if is_git(value):
                st["gitvars"].add(name)
            i += 1
        elif time_limit(tokens[i:]):
            tokens = tokens[:i] + tokens[i + time_limit(tokens[i:]):]
        elif t in KEYWORDS:
            i += 1
        elif t == "function":
            i += 2
        elif t == "coproc":
            i += 2 if tokens[i + 2:i + 3] == ["{"] else 1
        elif redirect:
            i += 2 if t == redirect.group() else 1
        else:
            break
    if i >= len(tokens):
        return None
    command, rest = tokens[i], [t for t in tokens[i + 1:] if not TRAILING_REDIRECT.match(t)]
    name = os.path.basename(command)
    words, wrapped_env, message = unwrap([command] + rest, list(env), st)
    if message:
        return message
    if name not in ("git", "gh") and any(store in t for t in tokens for store in CREDENTIAL_STORES):
        return "a command naming a cloud credential store (.gcloud/, firebase-tools.json, .config/gcloud/) was blocked: " + OPERATOR
    message = operator_only(words, wrapped_env)
    if message:
        return message
    if name in ("cd", "pushd", "popd"):
        st["dir"] = resolve(st["dir"], rest[0]) if name != "popd" and len(rest) == 1 else None
        return None
    if name == "git":
        return check_git(rest, st, env)
    if name == "gh":
        return check_gh(rest)
    var = re.match(r"\$\{?(\w+)", command)
    if command.endswith("$(git)") or var and var.group(1) in st["gitvars"]:
        return INDIRECT
    if name == "direnv" and words and is_git(words[0]):
        return INDIRECT
    if name in WRAPPERS and not (name == "command" and ("-v" in rest or "-V" in rest)):
        if any(is_git(t) or name in STRING_WRAPPERS and GIT_WORD.search(t) for t in rest):
            return INDIRECT
        if name in SHELLS and all(t.startswith("-") for t in rest) and GIT_WORD.search(raw):
            return INDIRECT
    return None


def block(message):
    sys.stderr.buffer.write(("git-guard: " + message + "\n").encode("utf-8", "replace"))
    sys.stderr.flush()
    sys.exit(2)


raw_input = sys.stdin.buffer.read().decode("utf-8", "replace")
command = None
try:
    data = json.loads(raw_input)
    command = (data.get("tool_input") or {}).get("command") or ""
    if not isinstance(command, str):
        raise ValueError("command is not text")
    cwd = data.get("cwd")
    parts = []
    parse(command, parts)
    st = {"dir": cwd if isinstance(cwd, str) and cwd else os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd(),
          "branch": None, "gitvars": set()}
    scopes = []
    for item in parts:
        if item == "(":
            scopes.append((st["dir"], st["branch"]))
        elif item == ")":
            st["dir"], st["branch"] = scopes.pop() if scopes else (st["dir"], st["branch"])
        else:
            message = check_segment(item, st, command)
            if message:
                block(message)
except Exception:
    if GIT_WORD.search(command if isinstance(command, str) else raw_input):
        block(UNPARSEABLE)
PY
)"
exec python3 -I -c "$PROG"
