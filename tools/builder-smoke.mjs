// Run every builder prototype (and a few molecules) through the Node build of pw.x; print timings and
// the features the cost model uses. Exit code 1 if any run fails.
//   node tools/builder-smoke.mjs [--accuracy fast,normal] [--functional PBE,LDA] [--jobs 6]
import { readFileSync, mkdtempSync, symlinkSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_STATE, catalogue, generate, PROTOTYPES } from '../web/src/sandbox/builder.js';
import { newRun, feed } from '../web/src/qe/parse.js';

const HERE = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const accuracies = arg('accuracy', 'fast,normal').split(',');
const functionals = arg('functional', 'PBE,LDA').split(',');
const jobs = +arg('jobs', '6');
const lib = JSON.parse(readFileSync(path.join(HERE, 'web/public/pseudo-library/index.json'), 'utf8'));
const cat = catalogue(lib);

// one directory with every pseudopotential (bundled + mirror)
const pp = mkdtempSync(path.join(tmpdir(), 'pp-'));
for (const dir of ['web/public/pseudo', ...lib.sets.map((s) => `web/public/pseudo-library/${s.id}`)])
  for (const f of readdirSync(path.join(HERE, dir))) if (/\.upf$/i.test(f)) symlinkSync(path.join(HERE, dir, f), path.join(pp, f));

const cases = [];
for (const fn of functionals)
  for (const acc of accuracies) {
    for (const p of PROTOTYPES) cases.push({ name: `${p.id} ${p.example.join('')}`, st: { ...DEFAULT_STATE, proto: p.id, species: p.example, functional: fn, accuracy: acc } });
    for (const m of ['H2O', 'CH4', 'N2', 'CO']) cases.push({ name: `molecule ${m}`, st: { ...DEFAULT_STATE, source: 'molecule', molecule: m, functional: fn, accuracy: acc } });
  }

function run(c) {
  const g = generate(c.st, cat);
  const tag = `${c.st.functional} ${c.st.accuracy.padEnd(6)} ${c.name}`;
  if (g.errors.length) return Promise.resolve({ tag, skip: g.errors[0] });
  const d = mkdtempSync(path.join(tmpdir(), 'smoke-'));
  writeFileSync(path.join(d, 'pw.in'), g.input);
  const t0 = Date.now();
  return new Promise((resolve) => execFile('node', [path.join(HERE, 'build/node/pw.x.js'), '-i', 'pw.in'],
    { cwd: d, env: { ...process.env, ESPRESSO_PSEUDO: pp, ESPRESSO_TMPDIR: path.join(d, 'tmp') }, maxBuffer: 1 << 26 },
    (err, stdout) => {
      const r = newRun();
      for (const l of stdout.split('\n')) feed(r, l);
      rmSync(d, { recursive: true, force: true });
      resolve({ tag, ok: r.done && !r.errors.length, secs: (Date.now() - t0) / 1000, err: r.errors[0],
        f: { nat: g.meta.nat, nks: r.nks, nbnd: r.nbnd, npw: r.npw, wfc: g.meta.wfc, rho: g.meta.rho, vol: Math.abs(det(g.structure.cell)),
          iters: r.iterations.length, nspin: g.meta.magnetic ? 2 : 1, kgrid: g.meta.kpts, ibrav: g.meta.ibrav, nelec: g.meta.nelec, metal: g.meta.metal } });
    }));
}
const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

const results = [];
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < cases.length) {
    const r = await run(cases[next++]);
    results.push(r);
    console.log(r.skip ? `SKIP ${r.tag}: ${r.skip}` : `${r.ok ? 'ok  ' : 'FAIL'} ${r.tag} ${r.secs.toFixed(1)}s ${JSON.stringify(r.f)}${r.err ? ' ' + r.err : ''}`);
  }
}));
writeFileSync(path.join(HERE, 'build/builder-smoke.json'), JSON.stringify(results, null, 1));
rmSync(pp, { recursive: true, force: true });
const failed = results.filter((r) => r.ok === false);
console.log(`\n${results.filter((r) => r.ok).length} ok, ${failed.length} failed, ${results.filter((r) => r.skip).length} skipped`);
process.exit(failed.length ? 1 : 0);
