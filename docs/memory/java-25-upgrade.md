---
name: java-25-upgrade
description: Move the emulators from JDK 21 to JDK 25 only when firebase-tools 16 is adopted
metadata:
  type: project
---

firebase-tools 16 will require JDK 25+ for the emulators. Decided on 2026-12-13 to stay on JDK 21 until the repo moves to firebase-tools 16 (15.39.0 was the latest then).

**Why:** JDK 21 works today; changing early only removes a warning.

**How to apply:** when bumping firebase-tools to 16, `brew install openjdk@25` (LTS; not the installed non-LTS `openjdk` 27), then update the JAVA_HOME fallback in `scripts/firebase.sh`, `java-version` in `.github/workflows/ci.yml` and `.java-version`.
