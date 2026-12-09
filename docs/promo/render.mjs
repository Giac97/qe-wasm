// Render the promo graphics to PNG (2× pixel density) with headless Chrome:
//   node docs/promo/render.mjs     → docs/promo/plane-wave-lab-portrait.png (2160×2700), -landscape.png (2400×1350)
// The screenshots in img/ come from the app (dark theme, 2×); refresh them after visible changes to the app.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../e2e/package.json', import.meta.url));
const { chromium } = require('playwright-core');
const here = new URL('.', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
for (const [name, width, height] of [['portrait', 1080, 1350], ['landscape', 1200, 675]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.goto('file://' + here + name + '.html');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.board *')].filter((e) => {
    const r = e.getBoundingClientRect(), b = document.querySelector('.board').getBoundingClientRect();
    return r.width && (r.right > b.right + 1 || r.bottom > b.bottom + 1) && !e.closest('.right');
  }).map((e) => e.className || e.tagName).slice(0, 5));
  await page.screenshot({ path: `${here}plane-wave-lab-${name}.png`, clip: { x: 0, y: 0, width, height } });
  console.log(name, overflow.length ? `content outside the board: ${overflow.join(', ')}` : 'fits');
  await page.close();
}
await browser.close();
