import uPlot from 'uplot';
import { Plot, axis, palette, logValues } from '../components/Plot.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const errsOf = (pts) => { const ref = pts[pts.length - 1]; return pts.map((p) => Math.max(Math.abs(p.e - ref.e) * 1000, 1e-4)); };
import { setParam } from '../qe/input.js';
import { pwInput, ecutrhoFor } from '../systems/index.js';
import { Tiles, fmt } from './common.jsx';

// cutoff grids per system: the "hard" C needs a very different range from Si or Al
const GRIDS = {
  Si: [8, 10, 12, 14, 16, 20, 24, 28, 32, 40],
  C: [30, 40, 50, 60, 70, 80, 90, 100, 120],
  Al: [8, 10, 12, 14, 16, 20, 25, 30, 40],
  Cu: [20, 25, 30, 35, 40, 50, 60, 70, 80],
};

/** First cutoff from which every larger cutoff stays within `tol` of the reference (last point). */
export function convergedAt(pts, key, tol, scale = 1) {
  if (pts.length < 2) return null;
  const ref = pts[pts.length - 1][key];
  const i = pts.findIndex((_, j) => pts.slice(j).every((q) => Math.abs(q[key] - ref) * scale <= tol));
  return pts[i]?.ecut ?? null;
}

export default {
  id: 'cutoff',
  title: 'Basis-set convergence',
  short: 'How many plane waves are enough?',
  level: 'Convergence',
  systems: ['Si', 'C', 'Al', 'Cu'],
  controls: (sys) => [
    { id: 'k', label: 'k-point grid', min: 2, max: 8, step: 1, value: sys.metal ? 6 : 4, fmt: (v) => `${v}×${v}×${v}` },
    { id: 'tol', label: 'Target accuracy', min: 0.1, max: 10, step: 0.1, value: 1, unit: 'mRy/atom' },
  ],
  template: (v, sys) => pwInput(sys, { ecut: GRIDS[sys.id][0], k: v.k }),
  Guide: ({ system }) => {
    const g = GRIDS[system.id];
    return (
      <>
        <p>
          Plane waves e<sup>i(k+G)·r</sup> are kept only if their kinetic energy ½|k+G|² is below <code>ecutwfc</code>.
          A larger cutoff means a bigger, better basis — and a more expensive calculation (the number of plane waves grows as
          E<sub>cut</sub><sup>3/2</sup>).
        </p>
        <p>
          Because DFT is <b>variational</b>, enlarging the basis can only lower the total energy. <b>Run</b> scans
          the cutoff from {g[0]} to {g[g.length - 1]} Ry for this system (the editor shows the template; <code>ecutwfc</code>
          {system.metal && system.id === 'Cu' ? <> and <code>ecutrho</code> = 8 × <code>ecutwfc</code> are</> : ' is'} replaced on each run)
          and plots the error with respect to the best calculation.
        </p>
        <p>
          How hard a pseudopotential is depends on the element: compare silicon with carbon, and the norm-conserving Al with the
          <b> ultrasoft</b> Cu. Convergence is also a property of <i>what you measure</i>: compare energy and pressure.
        </p>
      </>
    );
  },
  questions: [
    'Is the energy curve monotonic? Which principle guarantees it?',
    'Silicon and diamond have the same structure. Why does carbon need a cutoff several times larger?',
    'Copper has 11 valence electrons including localised 3d states, yet converges at a moderate ecutwfc. What does the ultrasoft pseudopotential trade for that?',
    'Why do stresses (and forces) usually need a higher cutoff than total energies?',
  ],
  async execute(ctx) {
    const sys = ctx.system;
    const grid = GRIDS[sys.id];
    const natoms = sys.atoms.length;
    const pts = [];
    for (let i = 0; i < grid.length; i++) {
      const ecut = grid[i];
      ctx.progress(i, grid.length, `ecutwfc = ${ecut} Ry`);
      let input = setParam(ctx.input, 'system', 'ecutwfc', ecut);
      const rho = ecutrhoFor(sys, ecut);
      if (rho) input = setParam(input, 'system', 'ecutrho', rho);
      const [run] = await ctx.run([{ label: `ecutwfc = ${ecut}`, input }]);
      pts.push({ ecut, e: run.energy / natoms, p: run.pressure, nks: run.nks });
      ctx.set({ pts: [...pts] });
    }
  },
  compare: [
    { label: 'E conv. (1 mRy/atom)', get: (d) => { const c = convergedAt(d.pts || [], 'e', 1, 1000); return c != null ? `${c} Ry` : null; } },
    { label: 'P conv. (1 kbar)', get: (d) => { const c = convergedAt(d.pts || [], 'p', 1); return c != null ? `${c} Ry` : null; } },
    { label: 'Scanned', get: (d) => (d.pts?.length ? `${d.pts[0].ecut}–${d.pts[d.pts.length - 1].ecut} Ry` : null) },
  ],
  pin: (data, values, sys) => `${sys.formula} · k ${values.k}³`,
  View: ({ data, values, system, pins = [] }) => {
    const pts = data.pts || [];
    const grid = GRIDS[system.id];
    const complete = pts.length === grid.length;
    const ref = pts.length ? pts[pts.length - 1] : null;
    const errs = pts.map((p) => Math.max(Math.abs(p.e - ref.e) * 1000, 1e-4));
    const tol = values.tol;
    const conv = complete ? convergedAt(pts, 'e', tol, 1000) : null;
    const convP = complete ? convergedAt(pts, 'p', 1) : null;
    const [c1, c2] = palette();
    const pinned = pins.filter((p) => p.data.pts?.length > 1);
    const pinSeries = pinned.map((p) => ({ label: p.label, stroke: css(p.color), width: 1.6, dash: [5, 4], points: { size: 5, fill: css(p.color) }, spanGaps: true }));
    const pinKey = pinned.map((p) => p.key).join();
    const errTable = pts.length ? uPlot.join([[pts.map((p) => p.ecut), errs, pts.map(() => tol)], ...pinned.map((p) => [p.data.pts.map((q) => q.ecut), errsOf(p.data.pts)])]) : [[]];
    const pTable = pts.length ? uPlot.join([[pts.map((p) => p.ecut), pts.map((p) => p.p)], ...pinned.map((p) => [p.data.pts.map((q) => q.ecut), p.data.pts.map((q) => q.p)])]) : [[]];
    return (
      <>
        <Tiles items={[
          { label: 'Energy converged at', value: conv ?? '—', unit: ' Ry', accent: true, sub: `|ΔE| < ${tol} mRy/atom` },
          { label: 'Pressure converged at', value: convP ?? '—', unit: ' Ry', sub: '|ΔP| < 1 kbar' },
          ref && { label: `E at ${ref.ecut} Ry`, value: fmt(ref.e, 5), unit: ' Ry/atom' },
        ]} />
        <div class="card">
          <div class="card-head"><h3>Error vs. cutoff</h3><span class="hint">reference: highest cutoff</span></div>
          <Plot
            data={errTable}
            rebuildKey={`cut-${tol}-${system.id}-${pinKey}`}
            options={() => ({
              scales: { x: { time: false }, y: { distr: 3 } },
              axes: [axis('ecutwfc (Ry)'), axis('|E − E_ref| (mRy/atom)', { size: 60, values: logValues })],
              series: [{ label: 'ecutwfc' }, { label: '|ΔE|', stroke: c1, width: 2, points: { size: 7, fill: c1 } },
                { label: 'target', stroke: c2, dash: [6, 6], width: 1, points: { show: false }, spanGaps: true }, ...pinSeries],
            })}
          />
        </div>
        <div class="card">
          <div class="card-head"><h3>Pressure vs. cutoff</h3><span class="hint">from the stress tensor</span></div>
          <Plot
            data={pTable}
            rebuildKey={`cut-p-${system.id}-${pinKey}`}
            height={200}
            options={() => ({
              scales: { x: { time: false } },
              axes: [axis('ecutwfc (Ry)'), axis('P (kbar)', { size: 60 })],
              series: [{ label: 'ecutwfc' }, { label: 'P', stroke: c2, width: 2, points: { size: 7, fill: c2 }, spanGaps: true }, ...pinSeries],
            })}
          />
        </div>
      </>
    );
  },
};
