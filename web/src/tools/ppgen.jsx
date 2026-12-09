// Pseudopotential generator: any element, starting from a pslibrary 1.0.0 recipe, run with ld1.x in the browser.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Plot, axis, palette } from '../components/Plot.jsx';
import { Editor } from '../components/Editor.jsx';
import { CELLS } from '../components/PseudoPanel.jsx';
import { setParam } from '../qe/input.js';
import { readPsWfc, readLogder, poles, readLevels } from '../qe/ld1.js';
import { userPseudos } from '../engine/engine.js';
import { Tiles, fmt } from '../lessons/common.jsx';
import { PseudoViews } from '../components/PseudoViews.jsx';
import { Icon } from '../components/Icon.jsx';

// rows 7–9: Fr, Ra and the f-block (pslibrary has recipes for La–Lu and Ac–Pu)
const EXTRA = 'Fr:7:1 Ra:7:2 La:9:3 Ce:9:4 Pr:9:5 Nd:9:6 Pm:9:7 Sm:9:8 Eu:9:9 Gd:9:10 Tb:9:11 Dy:9:12 Ho:9:13 Er:9:14 Tm:9:15 Yb:9:16 Lu:9:17 '
  + 'Ac:10:3 Th:10:4 Pa:10:5 U:10:6 Np:10:7 Pu:10:8';
const TABLE = [...CELLS, ...EXTRA.split(' ').map((c) => { const [el, r, col] = c.split(':'); return { el, r: +r, c: +col }; })];
const FUNCTIONALS = { LDA: ['pz', 'PZ'], PBE: ['pbe', 'PBE'], PBEsol: ['pbesol', 'PBESOL'] };

let RECIPES = null;
const loadRecipes = () => (RECIPES ??= fetch(new URL('ld1-recipes.json', document.baseURI)).then((r) => r.json()));

/** A recipe as an ld1.x input for one functional, with log-derivatives and a fixed output prefix added. */
export function recipeInput(recipe, functional) {
  const [fct, gfun] = FUNCTIONALS[functional];
  let t = recipe.input.replaceAll('$fct', fct).replaceAll('$gfun', gfun).replaceAll('$nrel', '1');
  const cards = readCards(t);
  const rmax = Math.max(...cards.cards.map((c) => Math.max(c.rcut, c.rcutus)));
  t = setParam(t, 'input', 'prefix', 'ae');
  for (const [k, v] of [['rlderiv', +(rmax + 0.5).toFixed(2)], ['eminld', -4.0], ['emaxld', 2.0], ['deld', 0.01], ['nld', 3]]) t = setParam(t, 'input', k, v);
  // the note goes last: ld1.x reads namelists from the top, and a failed read of an optional &test just means "no tests"
  return t.replace(/\n*$/, '\n') + `! pslibrary 1.0.0 recipe ${recipe.name.replace('$fct', fct)} (A. Dal Corso, GPL-2.0-or-later), ${functional}\n`;
}

/** The pseudisation cards after &inputp: {at (line index of the count), cards: [{label, n, l, occ, ene, rcut, rcutus, rest}]}. */
export function readCards(text) {
  const lines = text.split('\n');
  const p = lines.findIndex((l) => /^\s*&inputp\b/i.test(l));
  let i = p + 1;
  while (i < lines.length && !/^\s*\/\s*$/.test(lines[i])) i++;
  const at = i + 1, n = parseInt(lines[at], 10);
  const cards = [];
  for (let k = 0; k < (n || 0); k++) {
    const f = (lines[at + 1 + k] || '').trim().split(/\s+/);
    cards.push({ label: f[0], n: +f[1], l: +f[2], occ: +f[3], ene: +f[4], rcut: +f[5], rcutus: +f[6], rest: f.slice(7).join(' ') });
  }
  return { at, cards };
}

export function writeCards(text, cards) {
  const lines = text.split('\n');
  const { at } = readCards(text);
  const n = parseInt(lines[at], 10);
  const f2 = (x) => x.toFixed(2).padStart(6);
  const rows = cards.map((c) => `${c.label.padEnd(3)} ${String(c.n).padStart(2)} ${String(c.l).padStart(2)} ${f2(c.occ)} ${f2(c.ene)} ${f2(c.rcut)} ${f2(c.rcutus)}${c.rest ? '  ' + c.rest : ''}`);
  lines.splice(at + 1, n, ...rows);
  return lines.join('\n');
}

const value = (text, key) => { const m = text.match(new RegExp(`(?:^|[\\s,])${key}\\s*=\\s*('[^']*'|[^,\\s/]+)`, 'im')); return m ? m[1].replace(/'/g, '') : null; };
const upfName = (input) => value(input, 'file_pseudopw') || 'pseudo.UPF';

/**
 * An edited recipe must not carry the original pslibrary file name (it would pass for the published file in downloads
 * and in the sandbox): the first edit through the form appends "-edited".
 */
const markEdited = (input) => {
  const name = value(input, 'file_pseudopw');
  return name && !/-edited\.UPF$/i.test(name) ? setParam(input, 'inputp', 'file_pseudopw', `${name.replace(/\.UPF$/i, '')}-edited.UPF`) : input;
};

/** Problems ld1.x would stop on, checked before running: radii must be positive, and r_c ≤ r_c US. */
export function cardProblems(input) {
  const out = [];
  readCards(input).cards.forEach((c, row) => {
    if (!(c.rcut > 0) || !(c.rcutus > 0)) out.push({ row, text: `${c.label}: the radii must be positive` });
    else if (c.rcut > c.rcutus + 1e-9) out.push({ row, text: `${c.label}: r_c (${c.rcut}) is larger than r_c US (${c.rcutus}); ld1.x needs r_c ≤ r_c US` });
  });
  return out;
}

/** Left panel: element → recipe → parameters, or the raw ld1.x input. */
function Panel({ input, setInput, running, tab, setTab, onRun }) {
  const [db, setDb] = useState(null);
  const [el, setEl] = useState(null);
  const [functional, setFunctional] = useState('PBE');
  useEffect(() => { loadRecipes().then(setDb); }, []);
  const byEl = useMemo(() => { const m = {}; for (const r of db?.recipes || []) (m[r.element] ??= []).push(r); return m; }, [db]);
  const current = el ?? (value(input, 'title') || '').replace(/'/g, '');
  const tabs = [['recipe', 'Recipe'], ['input', 'ld1.x input'], ['guide', 'Guide']];
  const cur = tabs.some(([id]) => id === tab) ? tab : 'recipe';
  const { cards } = readCards(input);
  const edit = (text) => setInput(markEdited(text));
  const setCard = (k, key, val) => edit(writeCards(input, cards.map((c, i) => (i === k ? { ...c, [key]: val } : c))));
  const problems = cardProblems(input);
  // open with silicon, so the page shows a recipe and can run at once
  useEffect(() => { if (db && !/&inputp/i.test(input) && byEl.Si) { setEl('Si'); pick(byEl.Si[0]); } }, [db]);
  const num = (key) => { const v = value(input, key); return v == null ? null : parseFloat(v.replace(/d/i, 'e')); };
  const bool = (key) => /true/i.test(value(input, key) || '');
  const pick = (r) => setInput(recipeInput(r, functional));
  const recipeName = (input.match(/recipe (\S+)/) || [])[1];

  return (
    <>
      <div class="tabs">{tabs.map(([id, label]) => <button class={cur === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
      {cur === 'recipe' && (
        <div class="guide ppgen">
          <div class="pp-head">
            <h4>1 · Element</h4>
            <div class="segmented">{Object.keys(FUNCTIONALS).map((f) => <button type="button" class={functional === f ? 'on' : ''} disabled={running} onClick={() => setFunctional(f)}>{f}</button>)}</div>
          </div>
          <div class="ptable ptable-f">
            {TABLE.map(({ el: e, r, c }) => (
              <button type="button" class={'pt' + (byEl[e] ? '' : ' none') + (e === current ? ' on' : '')} style={{ gridRow: r, gridColumn: c }}
                disabled={!byEl[e] || running} onClick={() => { setEl(e); pick(byEl[e][0]); }}>{e}</button>
            ))}
          </div>
          {byEl[current] && (
            <>
              <h4>2 · Recipe</h4>
              <div class="recipes">
                {byEl[current].map((r) => {
                  const name = r.name.replace('$fct', FUNCTIONALS[functional][0]);
                  return (
                    <button type="button" class={'recipe' + (recipeName === name ? ' on' : '')} disabled={running} onClick={() => pick(r)}>
                      <b>{r.kind}</b> {r.accuracy === 'high' ? 'accurate' : 'cheaper'}{r.valence ? ` · suffix "${r.valence}"` : ''}
                      <code>{name}.UPF</code>
                    </button>
                  );
                })}
              </div>
              <p class="hint">pslibrary's name suffix: s, p, d (and f) = semicore shells kept in the valence; n = nonlinear core correction.</p>
            </>
          )}
          {cards.length > 0 && (
            <>
              <h4>3 · Pseudisation</h4>
              <table class="compare cards-table">
                <thead><tr><th>state</th><th>occ.</th><th title="reference energy (Ry); 0 = the all-electron eigenvalue">energy (Ry)</th><th title="norm-conserving matching radius (bohr)">r_c (bohr)</th><th title="ultrasoft / PAW radius (bohr)">r_c US (bohr)</th></tr></thead>
                <tbody>{cards.map((c, k) => (
                  <tr>
                    <td><b>{c.label}</b> <span class="hint">l={c.l}</span></td>
                    <td>{c.occ.toFixed(2)}</td>
                    {['ene', 'rcut', 'rcutus'].map((key) => (
                      <td><input type="number" step={0.05} disabled={running} value={c[key]} aria-label={`${c.label} ${{ ene: 'reference energy (Ry)', rcut: 'r_c (bohr)', rcutus: 'r_c US (bohr)' }[key]}`}
                        class={key !== 'ene' && problems.some((p) => p.row === k) ? 'invalid' : ''}
                        onChange={(e) => setCard(k, key, +e.currentTarget.value)} /></td>
                    ))}
                  </tr>
                ))}</tbody>
              </table>
              <div class="gb-row">
                <label>local potential <select disabled={running} value={num('lloc') ?? -1} onChange={(e) => edit(setParam(input, 'inputp', 'lloc', +e.currentTarget.value))}>
                  <option value={-1}>smoothed AE potential (lloc = −1)</option>{[0, 1, 2].map((l) => <option value={l}>channel l = {l}</option>)}
                </select></label>
                {num('lloc') === -1 && <label>r_loc <input type="number" step="0.05" disabled={running} value={num('rcloc') ?? ''} onChange={(e) => edit(setParam(input, 'inputp', 'rcloc', +e.currentTarget.value))} /> bohr</label>}
              </div>
              <div class="gb-row">
                <label class="gb-check"><input type="checkbox" disabled={running} checked={bool('nlcc')} onChange={(e) => edit(setParam(input, 'inputp', 'nlcc', e.currentTarget.checked))} /> nonlinear core correction</label>
                {bool('nlcc') && <label>r_core <input type="number" step="0.05" disabled={running} value={num('rcore') ?? ''} onChange={(e) => edit(setParam(input, 'inputp', 'rcore', +e.currentTarget.value))} /> bohr</label>}
              </div>
              <p class="hint">Energy: 0.00 uses the all-electron eigenvalue of a bound state; another value builds the channel at that
                energy (an unbound state). Everything else (configuration, augmentation, radial grid) is in the <b>ld1.x input</b> tab.</p>
              {problems.length > 0 && <p class="gb-error" role="alert">{problems.map((p) => p.text).join(' · ')}</p>}
              {/-edited\.UPF/i.test(upfName(input)) && <p class="hint">Edited recipe: the file is called <code>{upfName(input)}</code>, so that it is not taken for the published pslibrary file.</p>}
              <h4>4 · Generate</h4>
              <p>
                <button class="btn generate" disabled={running || problems.length > 0} onClick={onRun}><Icon name="play" size={14} /> Generate {upfName(input)}</button>
                <span class="hint"> (same as Run, Ctrl ↵) · then download it from the right-hand panel</span>
              </p>
            </>
          )}
          {!byEl[current] && <p class="hint">{db ? 'Pick an element.' : 'Loading the recipe library…'}</p>}
        </div>
      )}
      {cur === 'input' && (
        <div class="input-tab">
          <div class="input-note">The generation input for <code>ld1.x</code> (see INPUT_LD1 in the QE documentation). The Recipe tab edits this text.</div>
          <Editor value={input} onChange={setInput} />
        </div>
      )}
      {cur === 'guide' && <div class="guide"><div class="prose"><Guide /></div></div>}
    </>
  );
}

function Guide() {
  return (
    <>
      <p>
        A generator for <b>any element</b> from H to Pu. It starts from the recipes of{' '}
        <a href="https://github.com/dalcorso/pslibrary" target="_blank" rel="noreferrer">pslibrary 1.0.0</a> (A. Dal Corso,
        Comput. Mater. Sci. 95, 337 (2014)), the same recipes behind many SSSP files, and runs <code>ld1.x</code> in your browser.
      </p>
      <p>
        <b>US</b> (ultrasoft) and <b>PAW</b> recipes have two radii per channel: r<sub>c</sub> for the norm-conserving part and a
        larger one for the ultrasoft/PAW part. Larger radii make softer pseudopotentials (lower cutoffs) but worse copies of the
        atom. After generating, check the logarithmic derivatives for ghost states and compare the suggested cutoffs; the
        lesson <i>Build a pseudopotential</i> shows the trade-off step by step.
      </p>
      <p>
        The file is yours: download it, or use it in the sandbox, where you can test it in a crystal (equation of state,
        cutoff convergence) before trusting it. A changed recipe is no longer a pslibrary file: give it your own name.
      </p>
    </>
  );
}

function View({ data, input }) {
  const [c1, c2, c3] = palette();
  const [added, setAdded] = useState(false);
  useEffect(() => setAdded(false), [data.upf]);
  if (!data.upf) {
    const ready = /&inputp/i.test(input || '');
    return <div class="card"><div class="card-head"><h3>Pseudopotential</h3></div>
      <Plot data={[[]]} empty={ready ? `Press ▶ Run to generate ${upfName(input)}: the Download button appears here` : 'Pick an element and a recipe on the left'} /></div>;
  }
  const g = data.logAE ? data.logAE.l.map((ys, l) => (poles(data.logPS.l[l]) > poles(ys) ? `l = ${l}` : null)).filter(Boolean) : [];
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data.upf], { type: 'text/plain' })), download: data.name });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const colors = [c1, c2, c3, '--violet', '--green', '--pink'].map((c) => (c.startsWith('--') ? getComputedStyle(document.documentElement).getPropertyValue(c).trim() : c));
  let wTable = [[]], wSeries = [];
  if (data.wfc) {
    const rmax = 1.6 * data.rmax;
    const idx = data.wfc.r.map((r, i) => (r <= rmax ? i : -1)).filter((i) => i >= 0);
    const labels = Object.keys(data.wfc.ps);
    wTable = [idx.map((i) => data.wfc.r[i]), ...labels.flatMap((k) => [idx.map((i) => data.wfc.ae[k]?.[i] ?? null), idx.map((i) => data.wfc.ps[k][i])])];
    wSeries = [{ label: 'r' }, ...labels.flatMap((k, j) => [
      { label: `AE ${k}`, stroke: colors[j % colors.length], width: 2, points: { show: false } },
      { label: `PS ${k}`, stroke: colors[j % colors.length], width: 2, dash: [6, 4], points: { show: false } },
    ])];
  }
  let lTable = [[]], lSeries = [];
  if (data.logAE) {
    const clip = (ys) => ys.map((y) => (Math.abs(y) > 6 ? null : y));
    lTable = [data.logAE.e, ...data.logAE.l.flatMap((ys, l) => [clip(ys), clip(data.logPS.l[l])])];
    lSeries = [{ label: 'E' }, ...data.logAE.l.flatMap((_, l) => [
      { label: `AE l=${l}`, stroke: colors[l], width: 2, points: { show: false } },
      { label: `PS l=${l}`, stroke: colors[l], width: 2, dash: [6, 4], points: { show: false } },
    ])];
  }
  return (
    <>
      <Tiles items={[
        { label: 'File', value: data.name, unit: '', accent: true, wide: true, sub: `${data.type} · ${data.functional} · Z_val = ${data.zval}` },
        { label: 'Suggested cutoffs', value: data.cutoffs ? `${data.cutoffs.wfc} / ${data.cutoffs.rho}` : '—', unit: ' Ry', sub: 'ecutwfc / ecutrho, from ld1.x\'s estimate' },
        { label: 'Ghost states', value: data.logAE ? (g.length ? g.join(', ') : 'none') : '—', unit: '', sub: 'extra poles in the pseudo log-derivatives' },
      ]} />
      <div class="card">
        <div class="card-head">
          <h3>{data.name}</h3>
          <span class="pp-actions">
            <button class="ghost small" onClick={download}>Download</button>
            <button class="ghost small" disabled={added} onClick={() => { userPseudos.set(data.name, new TextEncoder().encode(data.upf)); setAdded(true); }}>
              {added ? 'Added to the sandbox' : 'Use it in the sandbox'}
            </button>
          </span>
        </div>
        {data.levels?.length > 0 && (
          <p class="hint">All-electron levels (Ry): {data.levels.map((l) => `${l.label} ${fmt(l.e, 3)}`).join(' · ')}</p>
        )}
      </div>
      <div class="card">
        <div class="card-head"><h3>Radial wavefunctions r·R(r)</h3><span class="hint">solid: all-electron · dashed: pseudo</span></div>
        <Plot data={wTable} rebuildKey={`ppgen-wfc-${data.name}-${wSeries.length}`} options={() => ({
          scales: { x: { time: false } }, axes: [axis('r (bohr)'), axis('r·R(r)', { size: 56 })], series: wSeries,
        })} />
      </div>
      <div class="card">
        <div class="card-head"><h3>Logarithmic derivatives at r = {fmt(data.rlderiv, 2)} bohr</h3><span class="hint">solid: all-electron · dashed: pseudo · l = 0, 1, 2</span></div>
        <Plot data={lTable} height={220} rebuildKey={`ppgen-log-${data.name}`} options={() => ({
          scales: { x: { time: false } }, axes: [axis('E (Ry)'), axis('ψ′/ψ', { size: 56 })], series: lSeries,
        })} />
      </div>
      <PseudoViews upf={data.upf} ps={data.wfc} aeWfc={data.aewfc} levels={data.levels} zed={data.zed}
        ecut={data.cutoffs?.wfc ?? null} ecutLabel="ld1.x's suggested ecutwfc" />
    </>
  );
}

export default {
  id: 'ppgen',
  title: 'Pseudopotential generator',
  short: 'Any element, from a pslibrary recipe',
  level: 'Tool',
  tool: true,
  controls: [],
  questions: [],
  template: () => '! Pick an element on the Recipe tab.\n',
  blocked: (input) => (!/&inputp/i.test(input) ? 'Pick an element and a recipe first.' : cardProblems(input)[0]?.text || null),
  Panel,
  Guide,
  async execute(ctx) {
    const name = upfName(ctx.input);
    const [run] = await ctx.run([{ label: `ld1.x ${name}`, program: 'ld1', input: ctx.input }]);
    const out = run.outputs || {}, log = (run.stdout || []).join('\n');
    const upf = out[name];
    if (!upf) throw new Error('ld1.x did not write the pseudopotential (see the program output)');
    const head = upf.match(/<PP_HEADER[\s\S]*?\/>/)?.[0] || '';
    const attr = (k) => head.match(new RegExp(`${k}="\\s*([^"]*)"`))?.[1];
    const sugg = (what) => +(upf.match(new RegExp(`Suggested minimum cutoff for ${what}:\\s*([\\d.]+)`))?.[1] ?? NaN);
    const { cards } = readCards(ctx.input);
    ctx.set({
      name, upf, type: attr('pseudo_type'), functional: attr('functional'), zval: +attr('z_valence'),
      cutoffs: Number.isFinite(sugg('wavefunctions')) ? { wfc: sugg('wavefunctions'), rho: sugg('charge density') } : null,
      levels: readLevels(log),
      wfc: out['aeps.wfc'] ? readPsWfc(out['aeps.wfc']) : null,
      aewfc: out['ae.wfc'] || null,
      zed: parseFloat(value(ctx.input, 'zed') || '') || null,
      logAE: out['ae.dlog'] ? readLogder(out['ae.dlog']) : null,
      logPS: out['aeps.dlog'] ? readLogder(out['aeps.dlog']) : null,
      rlderiv: +(value(ctx.input, 'rlderiv') || 0),
      rmax: Math.max(...cards.map((c) => Math.max(c.rcut, c.rcutus))),
    });
  },
  View,
};
