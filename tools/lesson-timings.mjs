// Typical run times per lesson slot, for the hint next to Run: from the last e2e/run-lessons.mjs run
// (e2e/shots/results.json; wall-clock seconds on the test machine, rounded up to 5 s).
//   node tools/lesson-timings.mjs > web/src/lessons/timings.json
import { readFileSync } from 'node:fs';
const results = JSON.parse(readFileSync(new URL('../e2e/shots/results.json', import.meta.url)));
const out = Object.fromEntries(Object.entries(results).filter(([, r]) => r.secs && !r.err).map(([slot, r]) => [slot, Math.ceil(r.secs / 5) * 5]));
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
