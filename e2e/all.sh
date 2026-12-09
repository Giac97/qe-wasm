#!/bin/bash
# Full browser regression against a running preview server (make serve), then the unit tests.
#   e2e/all.sh [url]        logs: build/e2e-<script>.log; exit status 1 if anything failed
cd "$(dirname "$0")/.."
URL=${1:-http://localhost:4173/}
curl -sf -o /dev/null "$URL" || { echo "no server at $URL: run 'make serve' first"; exit 2; }
mkdir -p build
fail=0
for t in landing run-lessons steps post sandbox pins finder edge-cases offline download; do
  t0=$(date +%s)
  if node e2e/$t.mjs "$URL" > build/e2e-$t.log 2>&1; then r=ok; else r=FAILED; fail=1; fi
  printf '%-12s %-6s %4ss   %s\n' "$t" "$r" "$(( $(date +%s) - t0 ))" "$(grep -E 'slots passed|slot\(s\) failed|FAILED$| ok$' build/e2e-$t.log | tail -1)"
done
(cd web && npm test > ../build/unit-tests.log 2>&1) && r=ok || { r=FAILED; fail=1; }
printf '%-12s %-6s        %s\n' unit "$r" "$(grep -E '^# (pass|fail)' build/unit-tests.log | tr '\n' ' ')"
exit $fail
