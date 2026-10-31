#!/bin/bash
# Export a clean copy of a QE git checkout (plus the submodules pw.x needs)
# and apply the wasm patch set. Runs on the host.
#   usage: tools/prepare-src.sh /path/to/QE [dest]
set -euo pipefail
QE=${1:?path to QE git checkout}
HERE=$(cd "$(dirname "$0")/.." && pwd)
DEST=${2:-$HERE/src/qe}
rm -rf "$DEST"; mkdir -p "$DEST"
git -C "$QE" archive HEAD | tar -x -C "$DEST"
for sm in external/devxlib external/mbd external/wannier90; do
  git -C "$QE/$sm" archive HEAD | tar -x -C "$DEST/$sm"
done
# QE's CMake clones a submodule unless "<submodule>/.git" exists ("Previous clone found"): an empty marker file
# keeps fresh configures offline and on the exported sources
for sm in external/devxlib external/mbd external/wannier90; do touch "$DEST/$sm/.git"; done
git -C "$QE" rev-parse HEAD > "$DEST/.qe-commit"
shopt -s nullglob
for p in "$HERE"/patches/*.patch; do
  echo "applying $(basename "$p")"
  patch -d "$DEST" -p1 --no-backup-if-mismatch < "$p"
done
