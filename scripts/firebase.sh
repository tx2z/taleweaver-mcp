#!/bin/sh
# Runs the Firebase CLI with a JDK 25 for the emulators (JAVA_HOME wins when already set, as in CI).
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home}"
exec firebase "$@"
