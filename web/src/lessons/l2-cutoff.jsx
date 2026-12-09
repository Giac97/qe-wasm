import uPlot from 'uplot';
import { Plot, axis, palette, logValues } from '../components/Plot.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// signed error against the highest cutoff (mRy/atom): below zero the energy approaches the reference from below
const errsOf = (pts) => { const ref = pts[pts.length - 1]; return pts.map((p, i) => (i === pts.length - 1 ? null : (p.e - ref.e) * 1000)); };
const pErrsOf = (pts) => { const ref = pts[pts.length - 1]; return pts.map((p, i) => (i === pts.length - 1 || p.p == null ? null : Math.max(Math.abs(p.p - ref.p), 1e-3))); };
/** Ticks of the symmetric-log (asinh) axis: 0 and ±1, ±10, ±100 … (no crowding around zero). */
const symSplits = (u, i, min, max) => {
  const out = [0];
  for (let d = 1; d <= 1e5; d *= 10) { if (d <= max) out.push(d); if (-d >= min) out.unshift(-d); }
  return out;
};
const symValues = (u, vals) => vals.map((v) => (v == null ? '' : String(v)));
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

/**
 * First cutoff from which every larger cutoff stays within `tol` of the reference (the last point). The reference itself
 * does not count: if only it qualifies, convergence was not reached in the scanned range (null).
 */
export function convergedAt(pts, key, tol, scale = 1) {
  const n = pts.length;
  if (n < 2) return null;
  const ref = pts[n - 1][key];
  const i = pts.findIndex((_, j) => j < n - 1 && pts.slice(j, n - 1).every((q) => Math.abs(q[key] - ref) * scale <= tol));
  return i >= 0 ? pts[i].ecut : null;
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
          DFT is <b>variational</b>: for a fixed Hamiltonian, enlarging the basis can only lower the total energy. Carbon
          shows exactly that. Silicon and aluminium do not: at low cutoff their energy lies <i>below</i> the converged value
          and rises first. Their pseudopotentials carry a <b>nonlinear core correction</b>, a frozen core charge that is
          represented with the same plane waves as the density, so at a low cutoff the Hamiltonian itself is different.
          The error chart keeps the sign for that reason.
        </p>
        <p>
          <b>Run</b> scans
          the cutoff from {g[0]} to {g[g.length - 1]} Ry for this system (the editor shows the template; <code>ecutwfc</code>
          {system.metal && system.id === 'Cu' ? <> and <code>ecutrho</code> = 8 × <code>ecutwfc</code> are</> : ' is'} replaced on each run)
          and plots the error with respect to the highest cutoff, the reference. A cutoff counts as converged only if every
          cutoff above it, short of the reference itself, stays within the target.
        </p>
        <p>
          How hard a pseudopotential is depends on the element: compare silicon with carbon, and the norm-conserving Al with the
          <b> ultrasoft</b> Cu. Convergence is also a property of <i>what you measure</i>: compare energy and pressure.
        </p>
      </>
    );
  },
  questions: [
    'Is the energy curve monotonic for carbon? For silicon? What guarantees it in one case and not in the other?',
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
    const errs = pts.length ? errsOf(pts) : [];
    const tol = values.tol;
    const conv = complete ? convergedAt(pts, 'e', tol, 1000) : null;
    const convP = complete ? convergedAt(pts, 'p', 1) : null;
    const [c1, c2] = palette();
    const pinned = pins.filter((p) => p.data.pts?.length > 1);
    const pinSeries = pinned.map((p) => ({ label: p.label, stroke: css(p.color), width: 1.6, dash: [5, 4], points: { size: 5, fill: css(p.color) }, spanGaps: true }));
    const pinKey = pinned.map((p) => p.key).join();
    const errTable = pts.length ? uPlot.join([[pts.map((p) => p.ecut), errs, pts.map(() => tol)], ...pinned.map((p) => [p.data.pts.map((q) => q.ecut), errsOf(p.data.pts)])]) : [[]];
    const pTable = pts.length ? uPlot.join([[pts.map((p) => p.ecut), pErrsOf(pts), pts.map(() => 1)], ...pinned.map((p) => [p.data.pts.map((q) => q.ecut), pErrsOf(p.data.pts)])]) : [[]];
    const notReached = (c) => (complete && c == null ? `not reached below ${ref.ecut} Ry` : null);
    return (
      <>
        <Tiles items={[
          { label: 'Energy converged at', value: conv ?? '—', unit: conv != null ? ' Ry' : '', accent: true, sub: notReached(conv) || `|ΔE| < ${tol} mRy/atom` },
          { label: 'Pressure converged at', value: convP ?? '—', unit: convP != null ? ' Ry' : '', sub: notReached(convP) || '|ΔP| < 1 kbar' },
          ref && { label: `E at ${ref.ecut} Ry`, value: fmt(ref.e, 5), unit: ' Ry/atom' },
        ]} />
        <div class="card">
          <div class="card-head"><h3>Error vs. cutoff</h3><span class="hint">reference: highest cutoff · symmetric log scale</span></div>
          <Plot
            data={errTable}
            rebuildKey={`cut-${tol}-${system.id}-${pinKey}`}
            options={() => ({
              scales: { x: { time: false }, y: { distr: 4, asinh: 0.1 } },
              axes: [axis('ecutwfc (Ry)'), axis('E − E_ref (mRy/atom)', { size: 60, values: symValues, splits: symSplits })],
              series: [{ label: 'ecutwfc' }, { label: 'E − E_ref', stroke: c1, width: 2, points: { size: 7, fill: c1 } },
                { label: `target ±${tol}`, stroke: c2, dash: [6, 6], width: 1, points: { show: false }, spanGaps: true }, ...pinSeries],
              // the lower edge of the target band (−tol), drawn rather than added as a second legend entry
              hooks: { draw: [(u) => {
                const g = u.ctx, Y = u.valToPos(-tol, 'y', true);
                g.save(); g.strokeStyle = c2; g.setLineDash([6 * devicePixelRatio, 6 * devicePixelRatio]); g.lineWidth = devicePixelRatio;
                g.beginPath(); g.moveTo(u.bbox.left, Y); g.lineTo(u.bbox.left + u.bbox.width, Y); g.stroke(); g.restore();
              }] },
            })}
          />
          <p class="card-note">Below zero: the energy lies under the converged value. Inside the dashed band: within the target.</p>
        </div>
        <div class="card">
          <div class="card-head"><h3>Pressure error vs. cutoff</h3><span class="hint">from the stress tensor · reference: highest cutoff{ref?.p != null ? ` (${fmt(ref.p, 1)} kbar)` : ''}</span></div>
          <Plot
            data={pTable}
            rebuildKey={`cut-p-${system.id}-${pinKey}`}
            height={200}
            options={() => ({
              scales: { x: { time: false }, y: { distr: 3 } },
              axes: [axis('ecutwfc (Ry)'), axis('|P − P_ref| (kbar)', { size: 60, values: logValues })],
              series: [{ label: 'ecutwfc' }, { label: '|ΔP|', stroke: c2, width: 2, points: { size: 7, fill: c2 }, spanGaps: true },
                { label: '1 kbar', stroke: css('--faint'), dash: [6, 6], width: 1.5, points: { show: false }, spanGaps: true }, ...pinSeries],
            })}
          />
        </div>
      </>
    );
  },
};
