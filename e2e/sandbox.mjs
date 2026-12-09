// Guided/expert sandbox end to end.
//   node e2e/sandbox.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('./shots/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
const problems = [], fails = [];
page.on('pageerror', (e) => problems.push(e.message));
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const section = (n) => `.gb-section:has(h4:has-text("${n}"))`;
const tiles = () => page.$$eval('.tile', (ts) => Object.fromEntries(ts.map((t) => [t.querySelector('.tile-label').textContent, t.querySelector('.tile-value').textContent])));
const timings = [];
async function run(timeout = 300000) {
  const est = await page.$eval('.gb-cost b', (e) => e.textContent).catch(() => null);
  const t0 = Date.now();
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop');
  await page.waitForSelector('.btn.run', { timeout });
  timings.push(`${est} → measured ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return page.$eval('.status.error', (e) => e.textContent).catch(() => null);
}

await page.goto(url + '#sandbox');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.waitForSelector('.gb-section');

// 0. every crystal prototype can be selected (and generates an input or says why not)
const protoNames = await page.$$eval('.gb-proto', (bs) => bs.map((b) => b.querySelector('b')?.textContent || b.textContent));
const unselectable = [];
for (let i = 0; i < protoNames.length; i++) {
  await page.click(`.gb-proto >> nth=${i}`);
  await page.waitForTimeout(150);
  if (await page.$eval('.gb-proto.on', (e) => e.textContent) !== await page.$eval(`.gb-proto >> nth=${i}`, (e) => e.textContent)) unselectable.push(protoNames[i]);
}
check(!unselectable.length && !problems.length, `all ${protoNames.length} prototypes selectable ${unselectable.join(', ')} ${problems.join('; ')}`);
await page.click('.gb-proto:has-text("diamond")');

// 1. default: diamond Si, LDA, scf
let err = await run();
check(!err && (await tiles())['Total energy'], `default Si scf runs ${err || ''}`);

// 2. molecule relax (CH4, LDA)
await page.click(`${section('1 · Structure')} button:has-text("Molecule")`);
await page.click('.gb-proto:has-text("CH₄")');
await page.click(`${section('2 · Task')} button:has-text("Relax atoms")`);
err = await run();
check(!err && +(await tiles())['Ionic steps'] > 0, `CH4 relax runs ${err || ''}`);
let t;

// 2b. IR spectrum of water (fast): relax + 8 displaced runs, Makov–Payne dipoles
await page.click('.gb-proto:has-text("H₂O")');
await page.click(`${section('4 · Accuracy')} button:has-text("Fast")`);
await page.click(`${section('2 · Task')} button:has-text("IR spectrum")`);
const irCost = await page.$eval('.gb-cost', (e) => e.textContent).catch(() => '');
check(/9 runs/.test(irCost), `IR estimate counts the runs: ${irCost.trim()}`);
err = await run(600000);
t = await tiles();
check(!err && t['IR-active vibrations'] === '3 of 3' && parseFloat(t['Strongest band']) > 1400, `H2O IR spectrum: ${t['IR-active vibrations']}, strongest ${t['Strongest band']} ${err || ''}`);
await page.screenshot({ path: out + 'sandbox-ir.png' });
check(await page.$eval('.gb-section:has(h4:has-text("2 · Task")) button:has-text("Bands + DOS")', (b) => b.disabled), 'crystal-only tasks disabled for a molecule');

// 3. Si bands + DOS (fast)
await page.click(`${section('1 · Structure')} button:has-text("Crystal")`);
await page.click('.gb-proto:has-text("diamond")');
await page.click(`${section('4 · Accuracy')} button:has-text("Fast")`);
await page.click(`${section('2 · Task')} button:has-text("Bands + DOS")`);
err = await run();
t = await tiles();
check(!err && /^0\.\d/.test(t['Indirect gap'] || '') && document_ok(t), `Si bands + DOS: gap ${t['Indirect gap']} ${err || ''}`);
await page.screenshot({ path: out + 'sandbox-bands.png' });

// 4. Al fcc EOS (fast)
await page.click('.gb-proto:has-text("fcc")');
await page.selectOption(`${section('1 · Structure')} select`, 'Al');
await page.click(`${section('2 · Task')} button:has-text("Equation of state")`);
err = await run();
t = await tiles();
const b0 = parseFloat(t['Bulk modulus B₀']);
check(!err && b0 > 40 && b0 < 120, `Al EOS: B0 = ${t['Bulk modulus B₀']} ${err || ''}`);

// 5. import a CIF (rutile) → needs PBE for Ti; check the estimate is shown, do not run
await page.click(`${section('1 · Structure')} button:has-text("Import file")`);
const cif = `data_rutile\n_cell_length_a 4.594\n_cell_length_b 4.594\n_cell_length_c 2.959\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_symmetry_equiv_pos_as_xyz\n'x, y, z'\n'-x, -y, z'\n'-y+1/2, x+1/2, z+1/2'\n'y+1/2, -x+1/2, z+1/2'\n'-x+1/2, y+1/2, -z+1/2'\n'x+1/2, -y+1/2, -z+1/2'\n'y, x, -z'\n'-y, -x, -z'\n'-x, -y, -z'\n'x, y, -z'\n'y+1/2, -x+1/2, -z+1/2'\n'-y+1/2, x+1/2, -z+1/2'\n'x+1/2, -y+1/2, z+1/2'\n'-x+1/2, y+1/2, z+1/2'\n'-y, -x, z'\n'y, x, z'\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nTi1 Ti 0 0 0\nO1 O 0.3048 0.3048 0\n`;
await page.fill('.gb-paste', cif);
await page.dispatchEvent('.gb-paste', 'change');
await page.waitForTimeout(300);
const note = await page.$eval(`${section('1 · Structure')} .gb-note`, (e) => e.textContent).catch(() => '');
check(/6 atoms/.test(note), `rutile CIF imported: ${note.trim()}`);
const lda = await page.$eval('.gb-summary', (e) => e.textContent);
check(/No LDA pseudopotential for Ti/.test(lda), 'LDA missing Ti is reported');
check(await page.$eval('.btn.run', (b) => b.disabled), 'Run disabled while not runnable');
await page.click(`${section('4 · Accuracy')} button:has-text("PBE")`);
await page.waitForTimeout(300);
const est = await page.$eval('.gb-cost', (e) => e.textContent).catch(() => null);
check(!!est, `PBE rutile estimate: ${est}`);

// 6. heavy job is blocked: perovskite, PBE, accurate
await page.click(`${section('1 · Structure')} button:has-text("Crystal")`);
await page.click('.gb-proto:has-text("cubic perovskite")');
await page.click(`${section('2 · Task')} button:has-text("Equation of state")`);
await page.click(`${section('4 · Accuracy')} button:has-text("Accurate")`);
await page.waitForTimeout(300);
const level = await page.$eval('.gb-summary', (e) => e.className);
check(/red/.test(level) && await page.$eval('.btn.run', (b) => b.disabled), `heavy job blocked (${level})`);
await page.screenshot({ path: out + 'sandbox-heavy.png' });

// 7. expert round trip: edit → back to guided asks first
await page.click('.mode-bar button:has-text("Expert")');
await page.click('.cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.insertText('\n! my edit\n');
let dialog = null;
page.once('dialog', async (d) => { dialog = d.message(); await d.accept(); });
await page.click('.mode-bar button:has-text("Guided")');
await page.waitForTimeout(400);
check(/discard/.test(dialog || ''), `confirmation before discarding edits: "${dialog}"`);
const restored = await page.$eval('.gb-proto.on', (e) => e.textContent);
check(/perovskite/.test(restored), `builder state restored (${restored})`);
await page.screenshot({ path: out + 'sandbox-guided.png' });

console.log('cost estimates:\n  ' + timings.join('\n  '));
console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'sandbox ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);

function document_ok(t) { return !!t['Electrons in valence bands']; }
