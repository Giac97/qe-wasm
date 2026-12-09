// Offline use and the result cache: the app is stored by the service worker, works without network, and an
// identical run is replayed from the cache.
//   node e2e/offline.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1480, height: 960 } });
const page = await context.newPage();
const problems = [], fails = [];
page.on('pageerror', (e) => problems.push(e.message));
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const tiles = () => page.$$eval('.tile', (ts) => ts.map((t) => t.textContent).join(' | '));
/** Run, timed inside the page from the click until the results are shown (Playwright's own click waits would add noise). */
async function run() {
  return page.evaluate(async () => {
    const t0 = performance.now();
    document.querySelector('.run-area .btn.run').click();
    await new Promise((r) => { const iv = setInterval(() => { if (!document.querySelector('.btn.stop') && document.querySelector('.tile')) { clearInterval(iv); r(); } }, 10); });
    return (performance.now() - t0) / 1000;
  });
}

// 1. first visit: the core (app + pw.x) is stored; "Save everything" stores the rest
await page.goto(url + '#scf/Si');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.waitForSelector('.storage-dot.ready', { timeout: 180000 }).catch(() => {});
const label = await page.$eval('.storage-offline', (e) => e.textContent);
check(/Works offline for what you have used/.test(label), `service worker core: "${label.trim()}"`);
await page.click('.storage-save');
await page.waitForFunction(() => /Everything saved/.test(document.querySelector('.storage-offline')?.textContent || ''), null, { timeout: 300000 }).catch(() => {});
const saved = await page.$eval('.storage-offline', (e) => e.textContent);
check(/Everything saved/.test(saved), `save everything: "${saved.trim()}"`);

// 2. a run, then the same run again: replayed from the result cache (eos: 7 pw.x runs)
await page.goto(url + '#eos/Si');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
const t1 = await run();
const first = await tiles();
const t2 = await run();
const note = await page.$eval('.status.cached', (e) => e.textContent).catch(() => null);
const second = await tiles();
check(note && /result cache/.test(note) && t2 < 0.5 * t1 && second.replace(/Wall time[^|]*/, '') === first.replace(/Wall time[^|]*/, ''),
  `second identical run: ${t2.toFixed(1)} s (first ${t1.toFixed(1)} s), "${note}", same results`);

// 3. a changed input is computed again
await page.click('.tabs button:has-text("Input")');
await page.click('.cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.insertText('\n! changed\n');
await run();
check(!(await page.$('.status.cached')), 'a changed input is computed, not replayed');

// 4. offline: reload without network and run a lesson that was not run before
await context.setOffline(true);
await page.goto(url + '#scf/C');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await run();
const err = await page.$eval('.status.error', (e) => e.textContent).catch(() => null);
check(!err && /Total energy/.test(await tiles()), `offline: page reloads and scf/C runs ${err || ''}`);

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'offline ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
