// Dark mode, phone layout, Stop, and error reporting.
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = new URL('./shots/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
const problems = [];

// dark mode, relax lesson, then Stop mid-run and run again
const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, colorScheme: 'dark', serviceWorkers: 'block' });
await page.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(url + '#relax');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.click('.btn.run');
await page.waitForTimeout(2500);
await page.screenshot({ path: out + 'dark-running.png' });
await page.click('.btn.stop');
await page.waitForSelector('.btn.run');
console.log('after stop:', await page.textContent('.status.error').catch(() => '(no status)'));
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });
await page.click('.btn.run');
await page.waitForSelector('.btn.stop');
await page.waitForSelector('.btn.run', { timeout: 300000 });
console.log('rerun after stop:', await page.$$eval('.tile', (t) => t.slice(-4).map((x) => x.textContent).join(' | ')));
await page.screenshot({ path: out + 'dark-relax.png' });

// sandbox: unknown pseudopotential, then an input error from pw.x itself
await page.goto(url + '#sandbox');
await page.waitForTimeout(500);
await page.click('.mode-bar button:has-text("Expert")');
const setInput = async (fn) => page.evaluate(fn);
await page.click('.cm-content');
await page.keyboard.press('Control+a');
await page.keyboard.insertText(`&control\n/\n&system\n ibrav=2, celldm(1)=10.2, nat=2, ntyp=1, ecutwfc=-5\n/\n&electrons\n/\nATOMIC_SPECIES\n Si 28.086 Si.pz-n-tm_pwlab.1.0.UPF\nATOMIC_POSITIONS (alat)\n Si 0 0 0\n Si 0.25 0.25 0.25\nK_POINTS gamma\n`);
await page.click('.btn.run');
await page.waitForSelector('.btn.run:not([disabled])', { timeout: 60000 });
await page.waitForTimeout(500);
console.log('pw.x error shown as:', await page.textContent('.status.error').catch(() => '(none)'));
await page.click('.cm-content');
await page.keyboard.press('Control+a');
await page.keyboard.insertText(`&control\n/\n&system\n ibrav=1, celldm(1)=10, nat=1, ntyp=1, ecutwfc=20\n/\n&electrons\n/\nATOMIC_SPECIES\n Xx 1.0 Xx.missing.UPF\nATOMIC_POSITIONS (alat)\n Xx 0 0 0\nK_POINTS gamma\n`);
await page.click('.btn.run');
await page.waitForTimeout(1500);
console.log('missing pseudo shown as:', await page.textContent('.status.error').catch(() => '(none)'));

// phone
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block' });
await phone.addInitScript(() => { try { localStorage.setItem('pwlab.cache', 'off'); } catch {} });   // compute, don't replay
phone.on('pageerror', (e) => problems.push('phone pageerror: ' + e.message));
await phone.goto(url + '#bands');
await phone.waitForSelector('.engine-dot.ready', { state: 'attached', timeout: 60000 });   // hidden in the collapsed phone menu
await phone.click('.btn.run');
await phone.waitForSelector('.btn.stop', { timeout: 10000 });
await phone.waitForSelector('.btn.run', { timeout: 300000 });
await phone.waitForTimeout(800);
const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
console.log('phone horizontal overflow px:', overflow);
await phone.screenshot({ path: out + 'phone.png', fullPage: true });
console.log(problems.length ? problems.join('\n') : 'no page errors');
await browser.close();
