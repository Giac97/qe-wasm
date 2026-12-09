// "⇩ .zip": inputs, pseudopotentials, outputs and run.sh of a calculation, before and after running it.
// With NATIVE_BIN=/path/to/qe/bin, the downloaded run.sh is also run with native QE and its energy compared with the app's.
//   node e2e/download.mjs [url]
import { chromium } from 'playwright-core';
import { execFileSync } from 'child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, existsSync } from 'fs';

const url = process.argv[2] || 'http://localhost:4173/';
const dir = new URL('../build/e2e-download/', import.meta.url).pathname;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, serviceWorkers: 'block', acceptDownloads: true });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
const problems = [], fails = [];
page.on('pageerror', (e) => problems.push(e.message));
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

/** Click ⇩ .zip, save and extract it; returns {dir, files (relative paths), read(path)}. */
async function download(tag) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('.zip-btn')]);
  const zip = `${dir}${tag}.zip`, out = `${dir}${tag}/`;
  await dl.saveAs(zip);
  execFileSync('unzip', ['-q', '-o', zip, '-d', out]);
  const files = [];
  const walk = (d, rel = '') => { for (const f of readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(d + f.name + '/', rel + f.name + '/') : files.push(rel + f.name); };
  walk(out);
  return { name: dl.suggestedFilename(), dir: out, files, read: (p) => readFileSync(out + p, 'utf8') };
}
async function run() {
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop', { timeout: 10000 });
  await page.waitForSelector('.btn.run', { timeout: 600000 });
}

await page.goto(url + '#scf/Si');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });

// 1. before running: the input and its pseudopotential, no outputs
let z = await download('scf-before');
check(z.name === 'pwlab-scf-Si.zip', `file name ${z.name}`);
check(z.files.includes('inputs/01_scf.in') && !z.files.some((f) => f.startsWith('outputs/')), `before running: ${z.files.join(', ')}`);
check(z.files.some((f) => /^pseudo\/Si\..*\.UPF$/.test(f)) && /licence:/.test(z.read('pseudo/SOURCES.txt')), 'pseudopotential with its licence');
check(/has not been run/.test(z.read('README.txt')), 'README says it has not run');

// 2. after running: the output too; run.sh reproduces the energy natively
await run();
const appE = parseFloat(await page.$eval('.tile:has(.tile-label:text-is("Total energy")) .tile-value', (e) => e.textContent));
z = await download('scf-after');
const out = z.files.find((f) => /^outputs\/01_.*\.out$/.test(f));
check(!!out && /^!\s+total energy/m.test(z.read(out)), `after running: ${z.files.join(', ')}`);
check(z.files.includes('outputs/01_scf/data-file-schema.xml') || z.files.some((f) => f.endsWith('data-file-schema.xml')), 'XML data file included');
if (process.env.NATIVE_BIN) {
  execFileSync('sh', [z.dir + 'run.sh'], { env: { ...process.env, QE_BIN: process.env.NATIVE_BIN }, stdio: 'ignore' });
  const nat = readdirSync(z.dir + 'native').find((f) => f.endsWith('.out'));
  const e = parseFloat(/^!\s+total energy\s+=\s+(\S+)/m.exec(readFileSync(z.dir + 'native/' + nat, 'utf8'))?.[1]);
  check(Math.abs(e - appE) < 1e-5, `native run.sh: E = ${e} Ry vs app ${appE} Ry`);
}

// 3. a multi-step lesson (scf → nscf → PDOS → bands → band PDOS), after running: every step, post-processing files
await page.goto(url + '#bands/Si');
await page.waitForTimeout(400);
z = await download('bands-before');
const nIn = z.files.filter((f) => f.startsWith('inputs/')).length;
check(nIn >= 3, `bands before running: ${nIn} inputs`);
await run();
z = await download('bands-after');
const ins = z.files.filter((f) => f.startsWith('inputs/'));
check(ins.length === nIn && z.files.filter((f) => /^outputs\/\d+_[^/]*\.out$/.test(f)).length === nIn, `bands after running: ${ins.join(', ')}`);
check(/projwfc\.x/.test(z.read('run.sh')) && z.files.some((f) => /pdos/.test(f)), 'projwfc step and its PDOS files');

// 4. a sweep (EOS): only the template before, every lattice constant after
await page.goto(url + '#eos/Si');
await page.waitForTimeout(400);
await run();
z = await download('eos-after');
check(z.files.filter((f) => f.startsWith('inputs/')).length >= 5, `EOS: ${z.files.filter((f) => f.startsWith('inputs/')).length} inputs`);

// 5. sandbox, guided bands task before running: the three generated steps
await page.goto(url + '#sandbox');
await page.waitForTimeout(500);
await page.click('.gb-section:has(h4:has-text("2 · Task")) button:has-text("Bands + DOS")');
z = await download('sandbox-bands');
check(z.files.filter((f) => f.startsWith('inputs/')).length === 3, `sandbox bands plan: ${z.files.filter((f) => f.startsWith('inputs/')).join(', ')}`);
check(existsSync(z.dir + 'run.sh'), 'run.sh present');

// 6. IR spectrum (CO₂: linear, the z displacements come from the y ones): ir.py reproduces the app's modes from its
// outputs; natively, run.sh repeats the displaced runs and a DFPT cross-check (relax at 1.5 × cutoff, ph.x, dynmat.x)
await page.goto(url + '#ir/CO2');
await page.waitForTimeout(400);
await run();
z = await download('ir-co2');
check(['ir.py', 'results/modes.csv', 'inputs/dfpt/1_relax.in', 'inputs/dfpt/2_ph.in', 'inputs/dfpt/3_dynmat.in'].every((f) => z.files.includes(f)), 'IR: analysis script, app results, DFPT inputs');
const csvModes = (text) => text.trim().split('\n').slice(1).map((l) => l.split(',').slice(1, 3).map(Number));
const app = csvModes(z.read('results/modes.csv'));
execFileSync('python3', ['-I', z.dir + 'ir.py', 'outputs'], { stdio: 'ignore' });
const again = csvModes(z.read('outputs/ir-modes.csv'));
check(app.length === 4 && again.every(([w, i], k) => Math.abs(w - app[k][0]) < 0.05 && Math.abs(i - app[k][1]) < 1e-3 + 1e-4 * app[k][1]),
  `IR: ir.py on the app's outputs = the app (${app.map(([w, i]) => `${w.toFixed(0)}:${i.toFixed(1)}`).join(' ')})`);
if (process.env.NATIVE_BIN) {
  const log = execFileSync('sh', [z.dir + 'run.sh'], { env: { ...process.env, QE_BIN: process.env.NATIVE_BIN }, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const nat = z.read('native/ir-modes.csv').trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
  check(nat.every((r, k) => Math.abs(r[1] - app[k][0]) < 0.5), `IR native finite differences = app: ${nat.map((r) => r[1].toFixed(1)).join(' ')}`);
  // DFPT: different cutoff and geometry, so a few % in frequency; intensities of the IR-active modes within ~25 %
  // (the 30 Ry finite-difference intensities are ~10–20 % unconverged for CO₂; docs/PLAN.md)
  const active = nat.filter((r) => r[2] > 0.02 * Math.max(...nat.map((x) => x[2])));   // the app's IR-active rule
  check(nat.every((r) => r.length === 6 && Math.abs(r[4] / r[1] - 1) < 0.04) && active.every((r) => Math.abs(r[5] / r[3] - 1) < 0.25),
    `IR DFPT cross-check: ${nat.map((r) => `${r[4].toFixed(0)}/${r[5].toFixed(2)}`).join(' ')} vs FD ${nat.map((r) => `${r[1].toFixed(0)}/${r[3].toFixed(2)}`).join(' ')}`);
  check(/sum rule broken by 0\.[0-2]\d+ e$/m.test(log), `DFPT Born charges: ${(/DFPT: .*/.exec(log) || ['?'])[0]}`);
}

// 6b. pseudopotential generator: opens with silicon picked, so there is an ld1.x job to download at once
await page.goto(url + '#ppgen');
await page.waitForSelector('.ptable-f .pt.on');
check(await page.$eval('.ptable-f .pt.on', (b) => b.textContent) === 'Si' && !(await page.$eval('.zip-btn', (b) => b.disabled)), 'generator: opens with Si picked, download offered');
await page.click('.ptable-f .pt:text-is("Si")');
await page.click('.recipe >> nth=0');
z = await download('ppgen-si');
const sh = z.read('run.sh');
check(/ld1\.x" < \.\.\/inputs\/01_.*\.in/.test(sh) && /cp -f '.*\.UPF' \.\.\/pseudo\//.test(sh), `generator: ld1.x step + UPF copied (${sh.split('\n').slice(-2).join(' | ')})`);
if (process.env.NATIVE_BIN) {
  execFileSync('sh', [z.dir + 'run.sh'], { env: { ...process.env, QE_BIN: process.env.NATIVE_BIN }, stdio: 'ignore' });
  check(readdirSync(z.dir + 'pseudo').some((f) => f.endsWith('.UPF')), 'generator: native ld1.x wrote the UPF into pseudo/');
}

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'download ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
