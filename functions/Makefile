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
.PHONY: help manual-check kb-check

help: ## List the targets
	@grep -hE '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | sed -E 's/^([a-zA-Z0-9_-]+):.*## /\1|/' | awk -F'|' '{printf "  make %-14s %s\n", $$1, $$2}'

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

# --- lang-ts ---
# Variables of this lang are TS_-prefixed. A kit names its own directories and tsconfig files with
# `override TS_DIRS := ...` and `override TS_PROJECTS := ...`, never `.`.
override TS_DIRS := src test
override TS_PROJECTS := tsconfig.json
override TS_SUPPRESSIONS := eslint-disable|/\*[[:space:]]*eslint([[:space:]]|-)|@ts-(ignore|nocheck|expect-error)|\.(skip|skipIf|todo|fixme|only)\(
override TS_SUPPRESSION_FILES = --include='*.ts' --include='*.mts' --include='*.cts' --include='*.tsx' --include='*.html' $(TS_DIRS)
# .nvmrc is the only owner of the Node version; it sits at the lang root, which is this directory or its parent.
override TS_NVMRC := $(firstword $(wildcard $(ROOT)/.nvmrc $(ROOT)/../.nvmrc))

.PHONY: ts-needs-node ts-deps ts-typecheck ts-lint ts-format-check ts-format-check-dirs ts-audit

ts-needs-node:
	@[ -n "$(TS_NVMRC)" ] || { echo ".nvmrc not found in $(ROOT) or its parent" >&2; exit 1; }
	@want="$$(cut -d. -f1 "$(TS_NVMRC)")"; command -v node >/dev/null && [ "$$(node -p 'process.versions.node.split(".")[0]')" = "$$want" ] || { echo "Node $$want is required (version in .nvmrc): install it with nvm install, fnm install or brew install node@$$want, then open a new shell." >&2; exit 1; }
	@command -v pnpm >/dev/null || { echo "pnpm is not on PATH: run corepack enable (the packageManager field of package.json pins the version) or brew install pnpm." >&2; exit 1; }

ts-deps: ts-needs-node ## Install the locked dependencies at the lang root when the lockfile is newer than node_modules
	@cd "$(dir $(TS_NVMRC))" && { [ -f node_modules/.modules.yaml ] && [ ! pnpm-lock.yaml -nt node_modules/.modules.yaml ]; } || $(BOUND) 600 pnpm install --frozen-lockfile

ts-typecheck: ts-deps
	@cd "$(ROOT)" && for project in $(TS_PROJECTS); do pnpm exec tsc --noEmit -p "$$project" || exit 1; done

ts-lint: ts-deps
	@cd "$(ROOT)" && $(call suppression_check,$(TS_SUPPRESSIONS),$(TS_SUPPRESSION_FILES))
	@cd "$(ROOT)" && $(BOUND) 300 pnpm exec eslint --max-warnings 0 $(TS_DIRS)

# ts_format_check(<directory to run in>,<directories to check>). Prettier reads .gitignore and, of .prettierignore, only the patterns
# with an APPROVED note in a comment on the line above and the exceptions (`!`), which can only add files to the check. They go to
# a temporary file in the directory it runs in, because prettier resolves patterns from the directory of the ignore file.
define ts_format_check
cd "$(1)" && set -- --ignore-path .gitignore; \
	  kept="$$([ ! -f .prettierignore ] || awk '/^[^#!]/ && prev ~ /^#.*($(APPROVED))/ { found = 1; kept = kept $$0 "\n" } /^!/ { kept = kept $$0 "\n" } { prev = $$0 } END { if (found) printf "%s", kept }' .prettierignore)"; \
	  if [ -n "$$kept" ]; then \
	    tmp="$$(mktemp .prettierignore.XXXXXX)" || exit 1; trap 'rm -f "$$tmp"' EXIT; \
	    printf '%s\n' "$$kept" > "$$tmp"; set -- "$$@" --ignore-path "$$tmp"; \
	  fi; \
	  $(BOUND) 300 pnpm exec prettier --check "$$@" $(2) || { [ ! -f .prettierignore ] || echo "a .prettierignore line counts here only with an 'approved YYYY-MM-DD' comment on the line above" >&2; exit 1; }
endef

ts-format-check: ts-deps
	@$(call ts_format_check,$(ROOT),$(TS_DIRS))

# ARGS is read from the environment, where make puts a command-line variable, and only as names of existing directories: a prettier
# option or a `!` pattern would switch the check off. The kit's own prettier is on PATH: a lang root without a kit installs none.
ts-format-check-dirs: ts-deps ## Format check of the project's own directories at the lang root: make ts-format-check-dirs ARGS="core web"
	@cd "$(dir $(TS_NVMRC))" && set -f && n=0 && for d in $$ARGS; do n=1; [ -d "$$d" ] || { echo "ts-format-check-dirs: not a directory in $$PWD: $$d" >&2; exit 1; }; done; \
	  [ "$$n" = 1 ] || { echo 'usage: make ts-format-check-dirs ARGS="<directory> ..."' >&2; exit 1; }
	@export PATH="$(ROOT)/node_modules/.bin:$$PATH"; set -f; $(call ts_format_check,$(patsubst %/,%,$(dir $(TS_NVMRC))),$$ARGS)

ts-audit: ts-needs-node ## Fail on a known vulnerability of high severity or worse in the dependencies
	@cd "$(ROOT)" && $(BOUND) 120 pnpm audit --audit-level high

# --- platform-firebase ---
# The kit or its platform layer defines NAME (the kit's name, also its Hosting deploy target), FIREBASE (the locked CLI,
# `pnpm exec firebase`), FIREBASE_ONLY (the deploy selector, e.g. hosting:<name>), FIREBASE_EMULATORS (the emulators to start)
# and FIREBASE_ACCOUNT (the Firebase account bound to the project directory). A layer that builds its own config sets
# FIREBASE_CONFIG to `--config <file>` and FIREBASE_READY to a shell command that fails unless that file is current; every
# deploy and emulator command passes the config and runs the check first.
override FIREBASE_DEMO = demo-$(NAME)
override FIREBASE_CONFIG =
override FIREBASE_READY = :
override EMULATORS_SECONDS := 3600
override FIREBASE_EMULATE = NO_UPDATE_NOTIFIER=1 $(FIREBASE) emulators:start --project $(FIREBASE_DEMO) --only $(FIREBASE_EMULATORS) --non-interactive
override FIREBASE_DEPLOY = $(FIREBASE) deploy --project prod --only $(FIREBASE_ONLY) --non-interactive $(FIREBASE_CONFIG)

# Shell snippet: sets d to the project top level (the nearest directory from ROOT up that holds .forja.json, where .envrc is written).
override PROJECT_TOP = d="$$(cd "$(ROOT)" && pwd -P)"; while [ ! -f "$$d/.forja.json" ] && [ "$$d" != / ]; do d="$$(dirname "$$d")"; done

# Java major version the Firebase emulators that run on the JVM (Firestore) need: firebase-tools 16 dropped older versions.
override FIREBASE_JDK_MIN := 25

# EMU_BOUND: $(EMU_BOUND) <seconds> <cmd>, for a command that starts emulator processes. Runs <cmd> in its own process group; on expiry,
# INT or TERM it sends TERM to the group, then KILL after 10 seconds, and finally KILL to any member left. Exits 124 on expiry,
# 128+signal on INT or TERM, otherwise 128+signal when the command died by a signal, else its exit code.
override EMU_BOUND := perl -e 'my $$t = shift; my $$pid = fork // die; unless ($$pid) { setpgrp 0, 0; exec @ARGV or exit 127 } my $$stop = 0; \
  my $$end = sub { $$stop ||= $$_[0]; kill "TERM", -$$pid; alarm 10 }; \
  $$SIG{ALRM} = sub { if ($$stop) { kill "KILL", -$$pid } else { $$end->(124) } }; $$SIG{INT} = sub { $$end->(130) }; $$SIG{TERM} = sub { $$end->(143) }; \
  alarm $$t; my $$r; do { $$r = waitpid $$pid, 0 } while ($$r < 0 && $$!{EINTR}); alarm 0; kill "KILL", -$$pid; \
  exit($$stop || ($$? & 127 ? 128 + ($$? & 127) : $$? >> 8))'

.PHONY: guard-direnv require-jdk deploy whoami emulators

# Succeeds in GitHub Actions (GITHUB_ACTIONS=true) or when CLOUDSDK_CONFIG is the project's .gcloud (direnv loaded).
guard-direnv:
	@[ "$${GITHUB_ACTIONS:-}" = true ] || { $(PROJECT_TOP); \
	  [ -f "$$d/.forja.json" ] || { echo "no .forja.json found above $(ROOT): this is not a composed project" >&2; exit 1; }; \
	  [ -n "$${CLOUDSDK_CONFIG:-}" ] && [ "$$(cd "$$(dirname "$$CLOUDSDK_CONFIG")" 2>/dev/null && pwd -P)/$$(basename "$$CLOUDSDK_CONFIG")" = "$$d/.gcloud" ] \
	  || { echo "CLOUDSDK_CONFIG is not this project's .gcloud: run direnv allow. If .envrc is already allowed, this shell did not load it; run:" >&2; \
	       echo "  direnv exec \"$$d\" make -C \"$(ROOT)\" deploy" >&2; exit 1; }; }

# Fails with the install command unless `java` on PATH is JDK FIREBASE_JDK_MIN or newer. A kit whose emulators run on the JVM adds it as a
# prerequisite of every target that starts them; a Hosting-only kit never needs it.
require-jdk:
	@v="$$(java -version 2>&1 | sed -n 's/^.* version "\([0-9][0-9]*\).*/\1/p' | head -n1)"; [ "$$v" != 1 ] || v=8; [ -n "$$v" ] && [ "$$v" -ge $(FIREBASE_JDK_MIN) ] \
	  || { echo "The Firestore emulator needs JDK $(FIREBASE_JDK_MIN) or newer on PATH (found: $${v:-no java}). Install it: brew install openjdk@$(FIREBASE_JDK_MIN) on macOS (then run the link command brew prints), or your package manager's OpenJDK $(FIREBASE_JDK_MIN) package, then open a new shell." >&2; exit 1; }

deploy: guard-direnv ## Deploy this kit's Firebase resources to prod (GitHub Actions and operator only; the agent never runs it)
	@$(MAKE) --no-print-directory whoami
	@cd "$(ROOT)" && $(FIREBASE_READY) && if [ "$${GITHUB_ACTIONS:-}" = true ]; then $(FIREBASE_DEPLOY); else env -u GOOGLE_APPLICATION_CREDENTIALS $(FIREBASE_DEPLOY) --account $(FIREBASE_ACCOUNT); fi

whoami: ## Show the Firebase account bound to this directory and the gcloud account of CLOUDSDK_CONFIG
	@cd "$(ROOT)" && $(FIREBASE) login:list
	@echo "CLOUDSDK_CONFIG=$${CLOUDSDK_CONFIG:-unset}"
	@if command -v gcloud >/dev/null; then echo "gcloud account: $$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null)"; else echo "gcloud is not installed"; fi

emulators: ## Start the Firebase emulators on the demo project (foreground; Ctrl-C stops it, it also stops after EMULATORS_SECONDS)
	@cd "$(ROOT)" && $(FIREBASE_READY) && $(DEV_BOUND) $(EMULATORS_SECONDS) env $(FIREBASE_EMULATE) $(FIREBASE_CONFIG)

# --- functions (Firebase Cloud Functions 2nd gen) ---
override NAME := taleweaver-api
override TS_PROJECTS := tsconfig.json tsconfig.core.json
override VITEST := pnpm exec vitest run --allowOnly=false
override TEST_REPORT := node_modules/.forja-vitest-report.json
override FIREBASE := pnpm exec firebase
override FIREBASE_ONLY = functions:$(NAME),firestore:rules,firestore:indexes
override FIREBASE_EMULATORS = functions,firestore,auth
override FIREBASE_ACCOUNT := tx2z.io@gmail.com
# Runs its argument (one shell command) inside the Functions, Firestore and Auth emulators on the demo project.
override FIREBASE_EXEC = env NO_UPDATE_NOTIFIER=1 METADATA_SERVER_DETECTION=none $(FIREBASE) emulators:exec --project $(FIREBASE_DEMO) --only $(FIREBASE_EMULATORS) --non-interactive $(FIREBASE_CONFIG)
# Shell snippet: exports each secret of DEV_SECRETS (`NAME=op://<vault>/<item>/<field>` entries separated by spaces, which a project
# sets below its project marker) for the emulators, read from 1Password unless the environment has a value. Never echoed.
override DEV_SECRETS_SH = for entry in $(DEV_SECRETS); do name="$${entry%%=*}"; [ -n "$${!name:-}" ] || { \
	  value="$$(op read "$${entry\#*=}")" && [ -n "$$value" ] || { echo "no value in 1Password for the secret $$name of DEV_SECRETS" >&2; exit 1; }; \
	  export "$$name=$$value"; }; done

.PHONY: build test dev check verify-phase verify

deploy: ts-deps
whoami: ts-deps
emulators: ts-deps require-jdk
emulators: override FIREBASE_READY = $(if $(strip $(DEV_SECRETS)),$(DEV_SECRETS_SH),:)

check: ts-typecheck ts-lint ts-format-check ## Fast gate: typecheck (shell and core), eslint with zero warnings (includes the core import allowlist), prettier check (no tests)

build: ts-deps ## Bundle src/index.ts into dist/functions/ (the Functions deploy source) with its package.json and lockfile
	@cd "$(ROOT)" && $(BOUND) 120 node build.mjs

test: build require-jdk ## Run every test once inside the Functions, Firestore and Auth emulators (demo project); fails when there is no test
	@cd "$(ROOT)" && $(EMU_BOUND) 300 $(FIREBASE_EXEC) '$(VITEST)'

verify-phase: build require-jdk ## Focused tests: make verify-phase FILTER=<test name substring>; fails when nothing matches
	@[ -n "$(FILTER)" ] || { echo "usage: make verify-phase FILTER=<test name substring>" >&2; exit 1; }
	@cd "$(ROOT)" && rm -f $(TEST_REPORT) && VITEST_FILTER="$(FILTER)" $(EMU_BOUND) 300 $(FIREBASE_EXEC) '$(VITEST) -t "$$VITEST_FILTER" --reporter=default --reporter=json --outputFile.json=$(TEST_REPORT)'
	@cd "$(ROOT)" && node -e 'process.exit(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).numPassedTests > 0 ? 0 : 1)' $(TEST_REPORT) \
	  || { echo "verify-phase: no test matched FILTER=$(FILTER)" >&2; exit 1; }

verify: check manual-check build test ts-audit ## Full gate: check, manual-check, build, all tests in the emulators, dependency audit

dev: build emulators ## Build, then run the Functions, Firestore and Auth emulators on the demo project (foreground; Ctrl-C stops it)
