// Headless end-to-end check: run every lesson (and every system of lessons that have them) in Chrome,
// check the result tiles against e2e/expect.mjs, save screenshots and e2e/shots/results.json.
//   node e2e/run-lessons.mjs [url] [lesson | lesson/system ...]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'fs';
import { EXPECT } from './expect.mjs';

const url = process.argv[2] || 'http://localhost:4173/';
const only = process.argv.slice(3);
const LESSONS = ['scf', 'cutoff', 'kpoints', 'elf', 'eos', 'xc', 'bands', 'relax', 'magnetism', 'md', 'vibrations', 'ir', 'twod', 'scfloop', 'pseudo', 'sandbox'];
const out = new URL('./shots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
let cur = 'load';
page.on('pageerror', (e) => problems.push(`[${cur}] pageerror: ${e.message}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`));

await page.goto(url);
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
console.log('engine:', await page.textContent('.engine-sub'));

// expand the lesson list into slots ("lesson" or "lesson/system")
const slots = [];
for (const id of LESSONS) {
  await page.goto(url + '#' + id);
  await page.waitForTimeout(300);
  const systems = await page.$eval('.systems', (el) => el.dataset.systems.split(',')).catch(() => []);
  for (const s of systems.length ? systems : [null]) {
    const slot = s ? `${id}/${s}` : id;
    if (!only.length || only.includes(id) || only.includes(slot)) slots.push(slot);
  }
}

const num = (t) => { const m = String(t).replace('−', '-').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
const results = {};
const failures = [];
for (const slot of slots) {
  cur = slot;
  await page.goto(url + '#' + slot);
  await page.waitForTimeout(400);
  const t0 = Date.now();
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop', { timeout: 10000 });
  await page.waitForSelector('.btn.run', { timeout: 600000 });
  const secs = (Date.now() - t0) / 1000;
  const err = await page.$eval('.status.error', (e) => e.textContent).catch(() => null);
  const tiles = Object.fromEntries(await page.$$eval('.tile', (ts) => ts.map((t) => [t.querySelector('.tile-label').textContent, t.querySelector('.tile-value').textContent])));
  results[slot] = { secs, err, tiles };
  const name = slot.replace('/', '-');
  await page.$eval('.right', (el) => { el.scrollTop = 0; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}${name}.png` });
  await page.$eval('.right', (el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}${name}-bottom.png` });

  const checks = [];
  if (err) checks.push(`error: ${err}`);
  for (const [label, [lo, hi]] of Object.entries(EXPECT[slot] || {})) {
    if (label === 'secs') { if (secs > hi) checks.push(`took ${secs.toFixed(0)} s > ${hi} s`); continue; }
    const v = num(tiles[label]);
    if (!(v >= lo && v <= hi)) checks.push(`${label} = ${tiles[label] ?? 'missing'} not in [${lo}, ${hi}]`);
  }
  if (!EXPECT[slot]) checks.push('no expectations in e2e/expect.mjs');
  // the page must actually show the requested system (guards against silent fallback to the default)
  const shownSlot = await page.evaluate(() => location.hash.slice(1));
  if (shownSlot !== slot) checks.push(`page shows #${shownSlot}`);
  if (checks.length) failures.push(`${slot}: ${checks.join('; ')}`);
  const shown = Object.entries(tiles).map(([k, v]) => `${k}=${v}`).join(' | ');
  console.log(`[${slot}] ${secs.toFixed(1)}s ${checks.length ? 'FAIL ' + checks.join('; ') : 'ok'}\n    ${shown}`);
}
writeFileSync(`${out}results.json`, JSON.stringify(results, null, 1));
console.log(problems.length ? '\nproblems:\n' + problems.join('\n') : '\nno console errors');
console.log(failures.length ? `\n${failures.length} slot(s) failed:\n` + failures.join('\n') : `\nall ${slots.length} slots passed`);
await browser.close();
process.exit(failures.length || problems.length ? 1 : 0);
