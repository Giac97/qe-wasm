// Start page: the SCF animation plays, links lead into the course and back, "Continue" remembers the last lesson,
// the static about page is there, nothing overflows at phone width.
//   node e2e/landing.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const problems = [], fails = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const step = () => page.$eval('.hero-step b', (e) => e.textContent).catch(() => null);

await page.goto(url);
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.waitForSelector('.hero-scf canvas', { timeout: 10000 });
const s1 = await step();
await page.waitForTimeout(2600);
const s2 = await step();
check(s1 && s2 && s1 !== s2, `animation advances: "${s1}" → "${s2}"`);
const ticks = await page.$$eval('.hero-tick', (t) => t.length);
check(ticks >= 5, `${ticks} iterations in the timeline`);
check(!(await page.$('.app')), 'start page shown without a hash');

await page.click('.hero-cta a:has-text("Start the course")');
await page.waitForSelector('.app .topbar h1');
check(/Your first SCF/.test(await page.textContent('.topbar h1')), 'Start the course → lesson 1');
await page.goto(url + '#eos/Si');
await page.waitForTimeout(300);
await page.click('.brand-home');
await page.waitForSelector('.hero-scf');
const cont = await page.$eval('.hero-cta', (e) => e.textContent);
check(/Continue: Equation of state/.test(cont), `logo → start page, with "${cont.match(/Continue:[^∞]*/)?.[0]?.trim()}"`);

const about = await page.goto(url + 'about.html');
check(about.ok() && /About Plane-Wave Lab/.test(await page.textContent('h1')), 'about.html is served');

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
phone.on('pageerror', (e) => problems.push('phone: ' + e.message));
await phone.goto(url);
await phone.waitForSelector('.hero-scf canvas');
const [sw, vw] = await phone.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
check(sw <= vw, `phone: no horizontal scroll (${sw} ≤ ${vw})`);

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length || problems.length ? `${fails.length} FAILED` : 'landing ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
