# Base targets. The contract targets check, verify-phase and verify come from the kit fragments appended below.
SHELL := /bin/bash

override ROOT := $(patsubst %/,%,$(dir $(abspath $(firstword $(MAKEFILE_LIST)))))

# Gate values are declared with override so a command-line VAR=... cannot change them; only FILTER and ARGS are meant for the command line.
# BOUND: hard wall-clock limit in seconds. DEV_BOUND: the same for a foreground server, stopping the child on expiry.
override BOUND := perl -e 'alarm shift; exec @ARGV'
override DEV_BOUND := perl -e 'my $$t = shift; my $$pid = fork // die; exec @ARGV unless $$pid; $$SIG{ALRM} = $$SIG{TERM} = sub { kill "TERM", $$pid }; alarm $$t; waitpid $$pid, 0; exit $$? >> 8'

# A suppression or relaxation is accepted only next to an operator note: a dated approval, or the shipped baseline marker.
override APPROVED := approved [0-9]{4}-[0-9]{2}-[0-9]{2}|forja baseline

# suppression_check(<ERE of suppression tokens>,<grep -r options and paths>): run from ROOT; fails on a matching line without a note on the same line.
suppression_check = hits="$$(grep -rnE '$(1)' $(2) | grep -vE '$(APPROVED)' || true)"; \
	[ -z "$$hits" ] || { echo "suppressions without an 'approved YYYY-MM-DD' or 'forja baseline' note:" >&2; echo "$$hits" >&2; exit 1; }

# relaxed_check(<awk condition on the lower-cased line l>,<files>): run from ROOT; fails on a matching line without a note on the same line or the line above.
relaxed_check = awk 'FNR == 1 { prev = "" } { l = tolower($$0) } ($(1)) && $$0 !~ /$(APPROVED)/ && prev !~ /$(APPROVED)/ { print FILENAME ":" FNR ": " $$0; bad = 1 } { prev = $$0 } END { exit bad }' $(2) \
	|| { echo "relaxed settings need an 'approved YYYY-MM-DD' or 'forja baseline' note on the line or the line above" >&2; exit 1; }

.DEFAULT_GOAL := help
.PHONY: help hooks manual-check kb-check

help: ## List the targets
	@grep -hE '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | sed -E 's/^([a-zA-Z0-9_-]+):.*## /\1|/' | awk -F'|' '{printf "  make %-14s %s\n", $$1, $$2}'

hooks: ## Install .githooks/pre-commit as a symlink in the repo's hooks dir; refuses to overwrite a real hook
	@cd "$(ROOT)" && \
	  { [ "$$(git config core.hooksPath)" != ".githooks" ] || { echo "pre-commit hook: via core.hooksPath=.githooks"; exit 0; }; } && \
	  { [ -z "$$(git config core.hooksPath)" ] || { echo "core.hooksPath is set ($$(git config core.hooksPath)): it points at a shared hooks dir; unset it or install the hook by hand" >&2; exit 1; }; } && \
	  hooks_dir="$$(cd "$$(git rev-parse --git-common-dir)" && pwd)/hooks" && hook="$$hooks_dir/pre-commit" && \
	  { [ -L "$$hook" ] || [ ! -e "$$hook" ] || { echo "$$hook exists and is not a symlink: move it away first" >&2; exit 1; }; } && \
	  mkdir -p "$$hooks_dir" && ln -sfn "$(ROOT)/.githooks/pre-commit" "$$hook" && echo "pre-commit hook: $$(readlink "$$hook")"

manual-check: ## Fail when a changed tests-manual case is not Passed
	@cd "$$(git -C "$(ROOT)" rev-parse --show-toplevel 2>/dev/null || echo "$(ROOT)")" && \
	  base=$$(for b in origin/main main; do git rev-parse --verify -q "$$b" >/dev/null && { echo "$$b"; break; }; done); \
	  if [ -z "$$base" ]; then echo "manual-check: no origin/main or main, skipped"; exit 0; fi; \
	  changed=$$(git diff --name-only --diff-filter=d "$$base"...HEAD; git diff --name-only --diff-filter=d HEAD); \
	  fail=0; \
	  tests=$$(printf '%s\n' "$$changed" | grep -E '^tests-manual/[0-9]{2}-.*\.md$$' | grep -v '^tests-manual/00-' | sort -u); \
	  for f in $$tests; do \
	    [ -f "$$f" ] || continue; \
	    cases=$$(grep -c '^### ' "$$f"); passed=$$(grep -c '^\*\*Result\*\*: Passed' "$$f"); \
	    if [ "$$cases" -ne "$$passed" ]; then echo "manual-check: $$f has $$cases case(s), $$passed Passed" >&2; fail=1; fi; \
	  done; \
	  exit $$fail

kb-check: ## Fail when committed code changed since the knowledge base was last analysed (run /update-kb)
	@cd "$$(git -C "$(ROOT)" rev-parse --show-toplevel 2>/dev/null || echo "$(ROOT)")" && \
	  out=$$($(BOUND) 30 .claude/hooks/kb-status.sh) || { echo "kb-check: .claude/hooks/kb-status.sh failed" >&2; exit 1; }; \
	  state=$$(printf '%s\n' "$$out" | sed -n 1p); \
	  case "$$state" in \
	    none|uninitialised) echo "kb-check: no knowledge base yet" ;; \
	    ok) echo "kb-check: knowledge base is current" ;; \
	    invalid*) echo "kb-check: $${state#invalid }" >&2; exit 1 ;; \
	    *) echo "kb-check: $${state#stale } knowledge base page(s) behind the code:" >&2; \
	       printf '%s\n' "$$out" | sed 1d | head -20 | sed 's/^/  /' >&2; \
	       [ "$$(printf '%s\n' "$$out" | sed 1d | wc -l)" -le 20 ] || echo "  ..." >&2; \
	       echo "run /update-kb" >&2; exit 1 ;; \
	  esac

# --- kit targets below ---

.PHONY: check verify
check: ## Run check in every kit directory
verify: ## Run verify in every kit directory

# --- functions: functions kit in functions/ ---
.PHONY: functions-help functions-check functions-verify functions-verify-phase
functions-help: ## List the targets of functions/
	@$(MAKE) --no-print-directory -C functions help
functions-check:
	@$(MAKE) --no-print-directory -C functions check
functions-verify:
	@$(MAKE) --no-print-directory -C functions verify
functions-verify-phase: ## Focused tests of functions/: make functions-verify-phase FILTER=...
	@$(MAKE) --no-print-directory -C functions verify-phase
check: functions-check
verify: functions-verify

# --- site: static-web/hugo kit in site/ ---
.PHONY: site-help site-check site-verify site-verify-phase
site-help: ## List the targets of site/
	@$(MAKE) --no-print-directory -C site help
site-check:
	@$(MAKE) --no-print-directory -C site check
site-verify:
	@$(MAKE) --no-print-directory -C site verify
site-verify-phase: ## Focused tests of site/: make site-verify-phase FILTER=...
	@$(MAKE) --no-print-directory -C site verify-phase
check: site-check
verify: site-verify

# --- project ---
# Gates of the workspace members no kit covers: core/ and web/.
PROJECT_DIRS := core web

check: project-check
verify: project-verify

.PHONY: project-check project-verify
project-check: ## Fast gate of core/ and web/: typecheck, eslint with zero warnings, prettier check (no tests)
	@cd "$(ROOT)" && for dir in $(PROJECT_DIRS); do (cd "$$dir" && pnpm exec tsc --noEmit) || exit 1; done
	@cd "$(ROOT)" && $(BOUND) 300 pnpm exec eslint --max-warnings 0 $(PROJECT_DIRS)
	@$(MAKE) --no-print-directory -C functions ts-format-check-dirs ARGS="$(PROJECT_DIRS)"

project-verify: project-check ## Full gate of core/ and web/: project-check, then every test once
	@cd "$(ROOT)" && for dir in $(PROJECT_DIRS); do $(BOUND) 600 pnpm --dir "$$dir" test || exit 1; done

.PHONY: dev-stack
dev-stack: ## Build web and functions, then serve Hosting (app origin http://localhost:5080), Functions, Firestore and Auth emulators on demo-taleweaver-api (foreground; Ctrl-C stops it)
	@$(MAKE) --no-print-directory -C functions build require-jdk
	@cd "$(ROOT)" && pnpm --dir web build --mode emulator && node scripts/emulators-config.mjs
	@cd "$(ROOT)" && $(DEV_BOUND) 3600 pnpm exec firebase emulators:start --config firebase.emulators.json --project demo-taleweaver-api
