// Post-processing programs in the app: pp.x density (lesson 1, expert sandbox) and projwfc.x PDOS / fat bands (lesson 5).
//   node e2e/post.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('./shots/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 } });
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
await page.click('button:has-text("Use it in the sandbox")');
await page.goto(url + '#sandbox');
await page.waitForSelector('.mode-bar');
await page.click('.mode-bar button:has-text("Expert")');
await page.click('.tabs button:has-text("Input")');
const text = await page.$eval('.cm-content', (el) => el.cmTile.view.state.doc.toString());
await page.click('.cm-content');
await page.keyboard.press('Control+a');
await page.keyboard.insertText(text.replace(/Si\.pz-vbc\.UPF/, 'Si.lab.UPF'));
err = await run();
check(/Si\.pz-vbc\.UPF/.test(text) && !err, `sandbox runs with the generated Si.lab.UPF ${err || ''}`);

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'post ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
