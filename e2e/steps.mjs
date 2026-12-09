// Multi-step input editor: edit a later step of a lesson workflow and of an expert sandbox workflow, run, check pw.x used it.
//   node e2e/steps.mjs [url]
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
// the whole document (CodeMirror renders only the lines in view, so .cm-line would truncate it); cmTile is CM internals
const editorText = () => page.$eval('.cm-content', (el) => el.cmTile.view.state.doc.toString());
async function openStep(n, pattern) {
  await page.click(`.step-tab >> nth=${n}`);
  await page.waitForFunction((re) => new RegExp(re).test(document.querySelector('.cm-content').cmTile.view.state.doc.toString()), pattern.source);
}
async function replaceEditor(text) {
  await page.click('.cm-content');
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(text);
  await page.waitForTimeout(200);
}
/** "number of Kohn-Sham states" of every pw.x step in the console, in order. */
async function ksStates() {
  if (!(await page.$('.console.open'))) await page.click('.console header');
  const text = await page.$eval('.console pre', (e) => e.textContent);
  await page.click('.console header');
  return [...text.matchAll(/number of Kohn-Sham states=\s*(\d+)/g)].map((m) => +m[1]);
}

await page.goto(url + '#bands/Si');
await page.waitForSelector('.engine-dot.ready', { timeout: 60000 });

// 1. lesson: the bands step is editable and the run uses the edit
await page.click('.tabs button:has-text("Input")');
const labels = await page.$$eval('.step-tab', (ts) => ts.map((t) => t.textContent));
check(labels.length === 5 && /bands/.test(labels[3]) && /projwfc/.test(labels[2]), `bands lesson shows its steps: ${labels.join(' | ')}`);
await openStep(3, /calculation\s*=\s*'bands'/);
const bandsInput = await editorText();
check(/calculation\s*=\s*'bands'/.test(bandsInput) && /K_POINTS tpiba/.test(bandsInput), 'third tab holds the bands input');
await replaceEditor(bandsInput.replace(/nbnd\s*=\s*\d+/, 'nbnd = 13'));
check(await page.$eval('.step-tab >> nth=3', (t) => t.classList.contains('edited')), 'edited step is marked');
let err = await run();
let ks = await ksStates();
check(!err && ks[ks.length - 1] === 13 && ks[1] !== 13, `lesson run used the edited bands step: KS states per step ${ks.join(', ')} ${err || ''}`);
await page.click('.tabs button:has-text("Input")');
await page.screenshot({ path: out + 'steps-lesson.png' });
await page.click('.input-note button:has-text("Reset")');
check(!(await page.$('.step-tab.edited')), 'Reset drops the edited step');

// 1b. LDA vs PBE: two inputs that differ only in the pseudopotential file
await page.goto(url + '#xc/C');
await page.click('.tabs button:has-text("Input")');
const xcTabs = await page.$$eval('.step-tab', (ts) => ts.map((t) => t.textContent));
const lda = await editorText();
await openStep(1, /C\.pbe-n-kjpaw_psl\.1\.0\.0\.UPF/);
const pbe = await editorText();
const differing = lda.split('\n').filter((l, i) => l !== pbe.split('\n')[i]);
check(xcTabs.join('|') === '1 LDA|2 PBE' && /C\.pz-n-kjpaw_psl/.test(lda) && differing.length === 1, `xc lesson: LDA/PBE inputs differ in ${differing.length} line(s): ${differing.join(' ').trim()}`);

// 2. sandbox: guided Si bands → Expert → edit the bands step → run
await page.goto(url + '#sandbox');
await page.waitForSelector('.gb-section');
await page.click(`${section('1 · Structure')} button:has-text("Crystal")`);
await page.click('.gb-proto:has-text("diamond")');
await page.click(`${section('4 · Accuracy')} button:has-text("Fast")`);
await page.click(`${section('2 · Task')} button:has-text("Bands + DOS")`);
await page.click('.tabs button:has-text("Input")');
const preview = await page.$$eval('.step-tab', (ts) => ts.length);
check(preview === 3, `guided preview shows ${preview} steps`);
await page.click('.mode-bar button:has-text("Expert")');
const expertTabs = await page.$$eval('.step-tab', (ts) => ts.map((t) => t.textContent));
check(expertTabs.length === 3 && await page.$('.step-actions'), `expert mode: editable steps ${expertTabs.join(' | ')}`);
await openStep(2, /calculation\s*=\s*'bands'/);
await replaceEditor((await editorText()).replace(/nbnd\s*=\s*\d+/, 'nbnd = 14'));
err = await run();
ks = await ksStates();
check(!err && ks.length === 3 && ks[2] === 14, `expert workflow ran 3 steps, the last with the edit: ${ks.join(', ')} ${err || ''}`);
const t = await page.$$eval('.tile', (ts) => Object.fromEntries(ts.map((x) => [x.querySelector('.tile-label').textContent, x.querySelector('.tile-value').textContent])));
check(/^0\.\d/.test(t['Indirect gap'] || '') && t['VBM at'] === 'Γ' && !!t['Electrons in valence bands'], `expert bands workflow shown as bands + DOS: gap ${t['Indirect gap']}, VBM ${t['VBM at']}, N ${t['Electrons in valence bands']}`);
await page.$eval('.right', (el) => { el.scrollTop = el.scrollHeight; });
await page.waitForTimeout(300);
await page.screenshot({ path: out + 'steps-expert-bands.png' });
await page.click('.tabs button:has-text("Input")');
await page.screenshot({ path: out + 'steps-expert.png' });

// 3. back to guided: the edit is noticed
let dialog = null;
page.once('dialog', async (d) => { dialog = d.message(); await d.accept(); });
await page.click('.mode-bar button:has-text("Guided")');
await page.waitForTimeout(400);
check(/discard/.test(dialog || ''), `guided asks before discarding the step edit: "${dialog}"`);

console.log(problems.length ? 'page errors: ' + problems.join('; ') : 'no page errors');
console.log(fails.length ? `${fails.length} FAILED` : 'steps ok');
await browser.close();
process.exit(fails.length || problems.length ? 1 : 0);
