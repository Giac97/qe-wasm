import uPlot from 'uplot';
import { Plot, axis, palette, logValues } from '../components/Plot.jsx';
import { setCard } from '../qe/input.js';
import { pwInput, cutoffs } from '../systems/index.js';
import { Tiles } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// Measured in wasm (2026-10-30): insulators reach < 1 mRy/atom by 3³–4³; Al converges erratically, Cu slowly.
const GRIDS = { ins: [1, 2, 3, 4, 6, 8], met: [4, 6, 8, 10, 12, 14, 16] };
const REF = { ins: 10, met: 18 };
const SMEARINGS = ['gaussian', 'mv', 'fd'];

// k-point convergence does not need converged cutoffs: use the pseudopotentials' "low" values
const lowCut = (sys) => cutoffs(sys, 'low').wfc;
const grid = (input, k, shift) => setCard(input, 'K_POINTS', `K_POINTS automatic\n  ${k} ${k} ${k}  ${shift} ${shift} ${shift}`);

/** First grid from which every denser grid stays within `tol` mRy/atom of the reference. */
function convergedAt(res, part, tol = 1) {
  const r = res?.[part];
  if (!r || r[REF[part]] == null) return null;
  const g = GRIDS[part];
  const i = g.findIndex((_, j) => g.slice(j).every((k) => r[k] != null && Math.abs(r[k].e - r[REF[part]].e) * 1000 < tol));
  return i < 0 ? `> ${g[g.length - 1]}³` : `${g[i]}³`;
}

export default {
  id: 'kpoints',
  title: 'k-points: insulator vs. metal',
  short: 'Brillouin-zone sampling and smearing',
  view3d: 'bz',
  level: 'Convergence',
  pickers: [
    { id: 'ins', label: 'Insulator', systems: ['Si', 'C', 'MgO'] },
    { id: 'met', label: 'Metal', systems: ['Al', 'Cu'] },
  ],
  controls: [
    { id: 'degauss', label: 'Smearing width (metal)', min: 0.005, max: 0.06, step: 0.005, value: 0.02, unit: 'Ry' },
    { id: 'smear', label: 'Smearing type (metal)', type: 'select', options: SMEARINGS, value: 1 },
  ],
  // the editor shows the metal: that is where smearing matters
  template: (v, sys) => pwInput(sys.parts[1], { ecut: lowCut(sys.parts[1]), k: 8, degauss: v.degauss, smearing: SMEARINGS[v.smear] }),
  Guide: () => (
    <>
      <p>
        Every quantity in a crystal is an integral over the Brillouin zone, which <code>pw.x</code> replaces by a sum over
        a finite <b>Monkhorst–Pack</b> grid of k-points. How quickly that sum converges depends on the electronic structure.
      </p>
      <p>
        In an <b>insulator</b> the occupied bands are smooth, completely filled functions of k and the sum converges
        exponentially. In a <b>metal</b> the occupation drops abruptly from 1 to 0 at the Fermi surface — the integrand
        is discontinuous and convergence is slow and erratic. <b>Smearing</b> replaces the step by a smooth function of
        width <code>degauss</code>.
      </p>
      <p>
        Pick one insulator and one metal. <b>Run</b> computes both on grids of increasing density and compares each with a
        much denser reference ({REF.ins}³ for the insulator, {REF.met}³ for the metal). The editor shows the metal's input; the
        insulator uses the standard template. Cutoffs are deliberately low: they do not affect k-point convergence much.
      </p>
    </>
  ),
  questions: [
    'Which material needs a denser grid for 1 mRy/atom accuracy? Explain using the shape of the occupation function.',
    'Al converges erratically while Cu converges smoothly but slowly. Look at their band structures in lesson 5: what is different at the Fermi level?',
    'Increase the smearing width: convergence with k gets faster — but what are you paying for it?',
    'Compare Gaussian, Marzari–Vanderbilt (mv) and Fermi–Dirac (fd) smearing at the same width.',
    'Why are the insulator grids shifted (1 1 1) while the metal grids are not? Try changing it in the editor.',
  ],
  async execute(ctx) {
    const [ins, met] = ctx.system.parts;
    const jobs = [
      ...[...GRIDS.ins, REF.ins].map((k) => ({ part: 'ins', sys: ins, k, input: grid(pwInput(ins, { ecut: lowCut(ins) }), k, 1) })),
      ...[...GRIDS.met, REF.met].map((k) => ({ part: 'met', sys: met, k, input: grid(ctx.input, k, 0) })),
    ];
    const res = { ins: {}, met: {} };
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i];
      ctx.progress(i, jobs.length, `${j.sys.formula} ${j.k}×${j.k}×${j.k}`);
      const [run] = await ctx.run([{ label: `${j.sys.formula} k=${j.k}`, input: j.input }]);
      res[j.part][j.k] = { e: run.energy / j.sys.atoms.length, nks: run.nks };
      ctx.set({ res: { ins: { ...res.ins }, met: { ...res.met } } });
    }
  },
  pin: (data, values, sys) => `${sys.formula} · ${SMEARINGS[values.smear]} ${values.degauss}`,
  compare: [
    { label: 'Insulator: 1 mRy/atom at', get: (d) => convergedAt(d.res, 'ins') },
    { label: 'Metal: 1 mRy/atom at', get: (d) => convergedAt(d.res, 'met') },
  ],
  View: ({ data, system, pins = [] }) => {
    const res = data.res || { ins: {}, met: {} };
    const [ins, met] = system.parts;
    const err = (r, part) => [GRIDS[part], GRIDS[part].map((k) => (r[part][k] && r[part][REF[part]] ? Math.max(Math.abs(r[part][k].e - r[part][REF[part]].e) * 1000, 1e-5) : null))];
    const [c1, c2] = palette();
    const pinned = pins.filter((p) => p.data.res);
    const xs = [...new Set([...GRIDS.ins, ...GRIDS.met])].sort((a, b) => a - b);
    const table = uPlot.join([err(res, 'ins'), err(res, 'met'), [xs, xs.map(() => 1)],
      ...pinned.flatMap((p) => [err(p.data.res, 'ins'), err(p.data.res, 'met')])]);
    const nk = (part) => GRIDS[part].map((k) => res[part][k]?.nks).filter(Boolean);
    return (
      <>
        <Tiles items={[
          { label: `${ins.formula}: 1 mRy/atom at`, value: convergedAt(res, 'ins') ?? '—', unit: '', accent: true, sub: nk('ins').length ? `${nk('ins').join(', ')} irreducible k` : null },
          { label: `${met.formula}: 1 mRy/atom at`, value: convergedAt(res, 'met') ?? '—', unit: '', accent: true, sub: nk('met').length ? `${nk('met').join(', ')} irreducible k` : null },
        ]} />
        <div class="card">
          <div class="card-head"><h3>Energy error vs. k-grid</h3><span class="hint">reference {REF.ins}³ (insulator) and {REF.met}³ (metal)</span></div>
          <Plot
            data={table}
            rebuildKey={`kpts-${system.id}-${pinned.map((p) => p.key).join()}`}
            empty="Run to compare an insulator with a metal"
            options={() => ({
              scales: { x: { time: false }, y: { distr: 3 } },
              axes: [axis('k-grid n (n×n×n)'), axis('|E − E_ref| (mRy/atom)', { size: 64, values: logValues })],
              series: [{ label: 'n' },
                { label: `${ins.formula} (insulator)`, stroke: c2, width: 2, points: { size: 7, fill: c2 }, spanGaps: true },
                { label: `${met.formula} (metal)`, stroke: c1, width: 2, points: { size: 7, fill: c1 }, spanGaps: true },
                { label: '1 mRy', stroke: 'rgba(160,160,160,.6)', dash: [5, 5], width: 1, points: { show: false }, spanGaps: true },
                ...pinned.flatMap((p) => [
                  { label: `${p.system.parts[0].formula} (${p.label})`, stroke: css(p.color), width: 1.4, dash: [5, 4], points: { size: 4, fill: css(p.color) }, spanGaps: true },
                  { label: `${p.system.parts[1].formula} (${p.label})`, stroke: css(p.color), width: 1.4, dash: [2, 3], points: { size: 4, fill: css(p.color) }, spanGaps: true },
                ])],
            })}
          />
        </div>
      </>
    );
  },
};
