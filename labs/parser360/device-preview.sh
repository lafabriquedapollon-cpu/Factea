#!/bin/bash
set -euo pipefail
root="$(pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export CORPUS="$tmp/corpus" DEVICE_OUT="$tmp/device-dist"
python3 labs/parser360/generate.py "$CORPUS"
node labs/parser360/device-build.mjs
cd "$DEVICE_OUT"
actual="$(LC_ALL=C find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"
test "$(find . -type f | wc -l)" -eq 30
test "$actual" = "3a9a72e192d851d90f3227f6608164a08d4ed04f2a1376c1ba324254008853f5"
test ! -e sw.js
echo "P360_EXACT_DIAGNOSTIC_MATCH $actual"
cd "$root"
test ! -e diagnostic-dist
cp -a "$DEVICE_OUT" diagnostic-dist
