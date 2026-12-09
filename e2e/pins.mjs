// Pin & compare: run a system, pin it, run another, check that overlays appear.
//   node e2e/pins.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('./shots/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
await page.goto(url);
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });

async function run(slot) {
  await page.goto(url + '#' + slot);
  await page.waitForTimeout(300);
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop');
  await page.waitForSelector('.btn.run', { timeout: 300000 });
}
const fails = [];
for (const [lesson, a, b, check] of [
  ['bands', 'Si', 'GaAs', async () => page.$$eval('.dos-pin', (e) => e.length)],
  ['eos', 'Si', 'C', async () => page.$$eval('.pin', (e) => e.length)],
  ['cutoff', 'Si', 'Al', async () => page.$$eval('.pin', (e) => e.length)],
]) {
  await run(`${lesson}/${a}`);
  await page.click('.pin-btn');
  await run(`${lesson}/${b}`);
  await page.waitForTimeout(500);
  const n = await check();
  const err = await page.$eval('.status.error', (e) => e.textContent).catch(() => null);
  await page.$eval('.right', (el) => { el.scrollTop = 280; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}pin-${lesson}.png` });
  console.log(`${lesson}: pinned ${a}, ran ${b}: overlay count ${n}${err ? ' ERROR ' + err : ''}`);
  if (n !== 1 || err) fails.push(lesson);
}
console.log(problems.length ? 'page errors:\n' + problems.join('\n') : 'no page errors');
console.log(fails.length ? `FAILED: ${fails.join(', ')}` : 'pins ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
