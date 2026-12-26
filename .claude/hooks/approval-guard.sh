#!/usr/bin/env bash
# PreToolUse hook for Edit, Write, MultiEdit and NotebookEdit. Reads the hook JSON on stdin and prints a
# permissionDecision "ask" (the operator confirms in the permission prompt) when the edit adds an
# "approved YYYY-MM-DD" or "forja baseline" note that the file does not already contain. Edit and MultiEdit compare
# each new_string with its old_string; Write and NotebookEdit compare the new text with the file on disk. An
# unreadable payload also asks. Any other edit produces no output and is left to the normal permission flow.
PROG="$(cat <<'PY'
import json, re, sys

MARKER = re.compile(r"approved [0-9]{4}-[0-9]{2}-[0-9]{2}|forja baseline")
REASON = ("This edit adds an approval note ('approved YYYY-MM-DD' or 'forja baseline'). Only the operator may "
          "approve a gate relaxation: confirm it only if you wrote or agreed to this note.")


def count(text):
    return len(MARKER.findall(text))


def on_disk(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return handle.read()
    except OSError:
        return ""


def adds_marker(tool, args):
    if tool == "MultiEdit":
        return any(count(e.get("new_string") or "") > count(e.get("old_string") or "") for e in args.get("edits") or [])
    if tool == "Edit":
        return count(args.get("new_string") or "") > count(args.get("old_string") or "")
    new = args.get("content") if tool == "Write" else args.get("new_source")
    return count(new or "") > count(on_disk(args.get("file_path") or args.get("notebook_path") or ""))


def ask():
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "ask",
                                             "permissionDecisionReason": REASON}}))


try:
    data = json.loads(sys.stdin.buffer.read().decode("utf-8", "replace"))
    if adds_marker(data.get("tool_name"), data.get("tool_input") or {}):
        ask()
except Exception:
    ask()
PY
)"
exec python3 -I -c "$PROG"
