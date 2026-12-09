// Pseudo Finder: pick an SSSP file for Si in the sandbox, apply recommended cutoffs, run (fetches from the mirror).
//   node e2e/finder.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('./shots/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
const problems = [], fetched = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('response', (r) => { if (r.url().includes('pseudo-library/') && !r.url().endsWith('index.json')) fetched.push(`${r.status()} ${r.url().split('/').pop()}`); });
await page.goto(url + '#sandbox');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.click('.mode-bar button:has-text("Expert")');
await page.click('.tabs button:has-text("Pseudopotentials")');
await page.waitForSelector('.ptable .pt');
await page.click('.pt:has-text("Si")');
const options = await page.$$eval('.pp-opt code', (c) => c.map((x) => x.textContent));
console.log('Si options:', options.join(' | '));
// the SSSP option is the library's PBE file (bundled files may mention SSSP in their notes too)
const sssp = await page.$('.pp-opt:has(code:text-is("Si.pbe-n-rrkjus_psl.1.0.0.UPF")) button:has-text("Use in input")');
await sssp.click();
await page.click('button:has-text("Set recommended cutoffs")');
await page.waitForTimeout(300);
const usedRows = await page.$$eval('.pp-used tr', (rs) => rs.map((r) => r.textContent));
console.log('used:', usedRows.join(' | '));
await page.screenshot({ path: out + 'finder.png' });
await page.click('.tabs button:has-text("Input")');
await page.waitForSelector('.cm-content');   // the editor mounts after the tab switch
const text = await page.$eval('.cm-content', (e) => e.innerText);
console.log('input has SSSP file:', /Si\.pbe-n-rrkjus_psl\.1\.0\.0\.UPF/.test(text), '| cutoffs:', (text.match(/ecutwfc = \S+|ecutrho = \S+/g) || []).join(', '));
await page.click('.btn.run');
await page.waitForSelector('.btn.stop');
await page.waitForSelector('.btn.run', { timeout: 300000 });
const err = await page.$eval('.status.error', (e) => e.textContent).catch(() => null);
const energy = await page.$eval('.tile-accent .tile-value', (e) => e.textContent).catch(() => null);
console.log('run:', err ? 'ERROR ' + err : `ok, E = ${energy}`, '| fetched from mirror:', fetched.join(', ') || 'nothing');
console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
await browser.close();
process.exit(err || problems.length || !fetched.length ? 1 : 0);
