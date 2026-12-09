// README screenshots (docs/img): runs a few lessons and crops the interesting cards.
//   node e2e/screenshots.mjs [url]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('../docs/img/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, colorScheme: 'light', serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
async function run() {
  await page.click('.btn.run');
  await page.waitForSelector('.btn.stop');
  await page.waitForSelector('.btn.run', { timeout: 300000 });
}

// band structure with orbital character + PDOS: the whole window
await page.goto(url + '#bands/GaAs');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await run();
await page.click('.character-bar button:has-text("As p")');
await page.$eval('.card:has(h3:has-text("Kohn–Sham bands"))', (el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(600);
await page.screenshot({ path: out + 'bands.png' });

// valence density of Si: structure card (isosurface of the bond network) and the slice
await page.goto(url + '#scf/Si');
await run();
await page.waitForTimeout(1500);
const right = await page.$('.right');
await right.evaluate((el) => { el.scrollTop = 0; });
const box = await (await page.$('.structure-card')).boundingBox();
const slice = await (await page.$('.card:has(.slice)')).boundingBox();
await page.$eval('.card:has(.slice)', (el) => el.scrollIntoView({ block: 'end' }));
await page.waitForTimeout(400);
await (await page.$('.card:has(.slice)')).screenshot({ path: out + 'density-slice.png' });
await page.$eval('.right', (el) => { el.scrollTop = 0; });
await page.waitForTimeout(400);
await (await page.$('.structure-card')).screenshot({ path: out + 'density.png' });
void box; void slice;

// pseudopotential generator: Fe PAW, generated
await page.goto(url + '#ppgen');
await page.waitForSelector('.ptable-f .pt:not(.none)');
await page.click('.ptable-f .pt:text-is("Fe")');
await run();
await page.waitForTimeout(500);
await page.screenshot({ path: out + 'ppgen.png' });

console.log('screenshots in', out);
await browser.close();
