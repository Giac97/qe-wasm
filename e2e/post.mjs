// Post-processing programs in the app: pp.x density (lesson 1, expert sandbox) and projwfc.x PDOS / fat bands (lesson 5).
//   node e2e/post.mjs [url]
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
async function run() {
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop');
  await page.waitForSelector('.btn.run', { timeout: 300000 });
  return page.$eval('.status.error', (e) => e.textContent).catch(() => null);
}

// 1. lesson 1: scf → pp.x; density slice + isosurface slider
await page.goto(url + '#scf/MgO');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
let err = await run();
check(!err && await page.$('.slice canvas') && await page.$('.iso-control'), `scf/MgO: density slice and isosurface ${err || ''}`);
const tiles = await page.$$eval('.tile-label', (ls) => ls.map((l) => l.textContent));
check(tiles.includes('SCF iterations'), 'run tiles still describe the pw.x step');
await page.screenshot({ path: out + 'post-density.png' });

// 2. lesson 5: projwfc.x after nscf (PDOS) and after bands (orbital character)
await page.goto(url + '#bands/Al');
err = await run();
const chans = await page.$$eval('.character-bar button', (bs) => bs.map((b) => b.textContent));
const legend = await page.$$eval('.dos-part-label', (ts) => ts.map((t) => t.textContent));
check(!err && chans.join('|') === 'off|Al s|Al p' && legend.join('|') === 'Al s|Al p', `bands/Al: channels ${chans.join(', ')} · PDOS ${legend.join(', ')} ${err || ''}`);
await page.click('.character-bar button:has-text("Al p")');
await page.$eval('.right', (el) => { el.scrollTop = el.scrollHeight; });
await page.waitForTimeout(400);
await page.screenshot({ path: out + 'post-fat.png' });

// 3. expert sandbox: add a pp.x step through the step editor
await page.goto(url + '#sandbox');
await page.waitForSelector('.gb-section');
await page.click(`${section('4 · Accuracy')} button:has-text("Fast")`);
await page.click('.mode-bar button:has-text("Expert")');
await page.click('.step-actions button:has-text("+ step")');
await page.selectOption('.step-program', 'pp');
await page.click('.cm-content');
await page.keyboard.press('Control+a');
await page.keyboard.insertText("&inputpp\n  plot_num = 0\n/\n&plot\n  iflag = 3, output_format = 6, fileout = 'rho.cube'\n/\n");
const tabs = await page.$$eval('.step-tab', (ts) => ts.map((t) => t.textContent));
check(tabs.length === 2 && /pp\.x/.test(tabs[1]), `expert steps: ${tabs.join(' | ')}`);
err = await run();
check(!err && await page.$('.iso-control'), `expert scf → pp.x shows the density ${err || ''}`);
await page.screenshot({ path: out + 'post-expert.png' });

// 4. ld1.x lesson: generate, test, scan; then use the new file in the sandbox
await page.goto(url + '#pseudo/Si');
await page.waitForSelector('.btn.run');
err = await run();
const ghost = await page.$eval('.tile:has(.tile-label:text-is("Ghost states")) .tile-value', (e) => e.textContent).catch(() => null);
check(!err && ghost === 'none' && await page.$('.card:has(h3:has-text("Radial wavefunctions")) canvas'), `pseudo/Si: ld1.x → pw.x, ghosts: ${ghost} ${err || ''}`);
const pw3s = await page.$eval('.tile:has(.tile-label:has-text("3S: 99.9"))', (t) => [t.querySelector('.tile-value').textContent, t.querySelector('.tile-sub')?.textContent || '']).catch(() => null);
check(pw3s && parseFloat(pw3s[0]) < 20 && /all-electron 3S: \d{3}/.test(pw3s[1]) && await page.$('.card:has(h3:has-text("Atomic levels")) svg'),
  `pseudo/Si plane-wave content: PS 3s ${pw3s?.[0]}, ${pw3s?.[1]}`);
await page.click('button:has-text("Use it in the sandbox")');
await page.goto(url + '#sandbox');
await page.waitForSelector('.mode-bar');
await page.click('.mode-bar button:has-text("Expert")');
await page.click('.tabs button:has-text("Input")');
const text = await page.$eval('.cm-content', (el) => el.cmTile.view.state.doc.toString());
await page.click('.cm-content');
await page.keyboard.press('Control+a');
await page.keyboard.insertText(text.replace(/Si\.pz-n-tm_pwlab\.1\.0\.UPF/, 'Si.lab.UPF'));
err = await run();
check(/Si\.pz-n-tm_pwlab\.1\.0\.UPF/.test(text) && !err, `sandbox runs with the generated Si.lab.UPF ${err || ''}`);

// 5. pseudopotential generator: Fe PAW recipe (PBE), widen one radius, generate, check the file and the plots
await page.goto(url + '#ppgen');
await page.waitForSelector('.ptable-f .pt:not(.none)');
await page.click('.ptable-f .pt:text-is("Fe")');
const recipes = await page.$$eval('.recipe', (rs) => rs.map((r) => r.textContent));
await page.click('.recipe >> nth=0');
await page.fill('.cards-table tbody tr:nth-child(5) td:nth-child(5) input', '1.6');
await page.dispatchEvent('.cards-table tbody tr:nth-child(5) td:nth-child(5) input', 'change');
const gen = await page.$eval('.cards-table tbody tr:nth-child(5) td:nth-child(5) input', (e) => e.value);
err = await run();
const ft = await page.$$eval('.tile', (ts) => Object.fromEntries(ts.map((x) => [x.querySelector('.tile-label').textContent, x.querySelector('.tile-value').textContent])));
check(recipes.length === 4 && gen === '1.6' && !err && /Fe\.pbe-spn-kjpaw/.test(ft['File'] || '') && /^\d+ \/ \d+/.test(ft['Suggested cutoffs'] || '') && ft['Ghost states'] === 'none',
  `ppgen Fe: ${recipes.length} recipes, file ${ft['File']}, cutoffs ${ft['Suggested cutoffs']}, ghosts ${ft['Ghost states']} ${err || ''}`);
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download")')]);
check(/\.UPF$/.test(dl.suggestedFilename()), `download offered: ${dl.suggestedFilename()}`);
const chLegend = await page.$$eval('.card:has(h3:has-text("Charges")) .u-legend .u-label', (ls) => ls.map((l) => l.textContent));
check(chLegend.some((l) => /partial core/.test(l)) && chLegend.some((l) => /AE core/.test(l)), `ppgen Fe charges: ${chLegend.join(', ')}`);
await page.screenshot({ path: out + 'post-ppgen.png' });

// 6. guided sandbox visualisation: H₂O highest occupied orbital, then the Si valence density
await page.goto(url + '#sandbox');
await page.waitForSelector('.mode-bar');
if (await page.$('.mode-bar button.on:has-text("Expert")')) {
  page.once('dialog', (d) => d.accept());   // "discard the edits / start a new guided build?"
  await page.click('.mode-bar button:has-text("Guided")');
}
await page.waitForSelector('.gb-section');
await page.click(`${section('1 · Structure')} button:has-text("Molecule")`);
await page.click('.gb-proto:has-text("H₂O")');
await page.click(`${section('2 · Task')} button:has-text("SCF")`);
await page.click(`${section('5 · Visualise')} button:has-text("Orbital")`);
await page.click(`${section('5 · Visualise')} button:has-text("highest occupied")`);
await page.click('.tabs button:has-text("Input")');
const vizTabs = await page.$$eval('.step-tab', (ts) => ts.map((t) => t.textContent));
check(vizTabs.length === 2 && /band 4/.test(vizTabs[1]) && /pp\.x/.test(vizTabs[1]), `guided steps: ${vizTabs.join(' | ')}`);
err = await run();
const sliceTitle = await page.$eval('.card:has(.slice) .hint', (e) => e.textContent).catch(() => null);
check(!err && await page.$('.iso-control') && /band 4/.test(sliceTitle || ''), `H₂O HOMO orbital: surface + slice "${sliceTitle}" ${err || ''}`);
await page.click('.view-toggle button:text-is("ac")');
await page.screenshot({ path: out + 'post-viz-orbital.png' });
await page.click('.tabs button:has-text("Build")');
await page.click(`${section('1 · Structure')} button:has-text("Crystal")`);
await page.click('.gb-proto:has-text("diamond")');
await page.click(`${section('5 · Visualise')} button:has-text("Valence density")`);
err = await run();
check(!err && await page.$('.card:has(.slice) canvas'), `Si density in the sandbox ${err || ''}`);

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'post ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
