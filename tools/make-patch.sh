#!/bin/bash
# Regenerate patches/0001-wasm-portability.patch from the edited tree in src/qe (host side).
#   usage: tools/make-patch.sh /path/to/QE
set -euo pipefail
QE=${1:?path to QE git checkout}
HERE=$(cd "$(dirname "$0")/.." && pwd)
P=$HERE/build/pristine
rm -rf "$P"; mkdir -p "$P"
git -C "$QE" archive HEAD | tar -x -C "$P"
cd "$P"
git init -q && git add -A && git -c user.name=x -c user.email=x@x commit -qm base
for f in $(cd "$HERE/src/qe" && grep -rlI . --exclude-dir=external | sort); do
  cmp -s "$HERE/src/qe/$f" "$f" 2>/dev/null || cp "$HERE/src/qe/$f" "$f"
done
git diff > "$HERE/patches/0001-wasm-portability.patch"
git diff --stat
