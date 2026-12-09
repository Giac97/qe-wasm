import uPlot from 'uplot';
import { Plot, axis, palette } from '../components/Plot.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
import { setParam } from '../qe/input.js';
import { birchMurnaghan, RYBOHR3_GPA } from '../qe/analysis.js';
import { BOHR_ANG } from '../qe/parse.js';
import { pwInput, aBohr } from '../systems/index.js';
import { ecutControl } from './l1-scf.jsx';
import { Tiles, fmt, Ref, dev } from './common.jsx';

/** Birch–Murnaghan fit of the scanned points; all lattices here are fcc, V = a³/4. */
function fitOf(pts) {
  const fit = pts.length >= 5 ? birchMurnaghan(pts.map((p) => p.V), pts.map((p) => p.E)) : null;
  return fit ? { ...fit, a0: Math.cbrt(4 * fit.V0) * BOHR_ANG } : null;
}

export default {
  id: 'eos',
  title: 'Equation of state',
  short: 'Lattice constants & bulk moduli',
  level: 'Properties',
  systems: ['Si', 'C', 'Ge', 'GaAs', 'Al', 'Cu', 'MgO'],
  controls: (sys) => [
    ecutControl(sys),
    { id: 'k', label: 'k-point grid', min: 2, max: 12, step: 1, value: sys.metal ? 8 : 4, fmt: (v) => `${v}×${v}×${v}` },
    { id: 'n', label: 'Number of volumes', min: 5, max: 11, step: 1, value: 7 },
    { id: 'range', label: 'Strain range ±', min: 1, max: 6, step: 0.5, value: 3, unit: '%' },
  ],
  template: (v, sys) => pwInput(sys, { ecut: v.ecut, k: v.k }),
  Guide: ({ system }) => (
    <>
      <p>
        The equilibrium lattice constant minimises the total energy. Computing E at several volumes and fitting a
        <b> Birch–Murnaghan</b> equation of state gives the equilibrium volume V<sub>0</sub>, the <b>bulk modulus</b>{' '}
        B<sub>0</sub> = V ∂²E/∂V² and its pressure derivative B′.
      </p>
      <div class="eq">E(V) = E<sub>0</sub> + 9V<sub>0</sub>B<sub>0</sub>/16 · {'{'} [η²−1]³ B′ + [η²−1]² (6 − 4η²) {'}'}
        <br />η = (V<sub>0</sub>/V)<sup>1/3</sup></div>
      <p>
        <b>Run</b> strains {system.name.toLowerCase()} uniformly around the experimental lattice constant ({system.ref.a.value} Å).
        Each point also yields the pressure directly from the <b>stress tensor</b>, an independent check of the fit (P = −dE/dV).
        Run several systems and compare the errors in the table below.
      </p>
    </>
  ),
  questions: [
    'LDA typically underestimates lattice constants by 1–2%. Is that what you find for every system? Which deviates most?',
    'The bulk modulus spans a factor of six between Ge and diamond. Relate it to bond length and bond strength.',
    'Compare the pressure from the stress tensor with −dE/dV from the fit. Lower the cutoff: which one degrades first? (Look up "Pulay stress".)',
    'The experimental values are measured at room temperature, the calculation is for static nuclei at 0 K. In which direction does that bias the comparison?',
  ],
  async execute(ctx) {
    const { n, range } = ctx.values;
    const a0 = aBohr(ctx.system);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = a0 * (1 - range / 100 + (2 * range / 100) * (i / (n - 1)));
      ctx.progress(i, n, `a = ${a.toFixed(3)} bohr`);
      const [run] = await ctx.run([{ label: `a = ${a.toFixed(3)}`, input: setParam(ctx.input, 'system', 'celldm(1)', +a.toFixed(4)) }]);
      pts.push({ a, V: a ** 3 / 4, E: run.energy, P: run.pressure });
      ctx.set({ pts: [...pts] });
    }
  },
  compare: [
    { label: 'a₀ (Å)', get: (d) => { const f = fitOf(d.pts || []); return f ? fmt(f.a0, 3) : null; } },
    { label: 'Δa vs exp.', get: (d, s) => dev(fitOf(d.pts || [])?.a0, s.ref.a) },
    { label: 'B₀ (GPa)', get: (d) => { const f = fitOf(d.pts || []); return f ? fmt(f.B0, 0) : null; } },
    { label: 'ΔB vs exp.', get: (d, s) => dev(fitOf(d.pts || [])?.B0, s.ref.B) },
    { label: 'B′', get: (d) => { const f = fitOf(d.pts || []); return f ? fmt(f.B1, 2) : null; } },
  ],
  pin: (data, values, sys) => `${sys.formula} · ${values.ecut} Ry`,
  View: ({ data, system, pins = [] }) => {
    const pts = data.pts || [];
    const fit = fitOf(pts);
    const [c1, c2] = palette();
    // common axes for every material: V / V_exp and energies per atom
    const curves = (pts, sys) => {
      if (!pts.length) return null;
      const f = fitOf(pts);
      const vexp = aBohr(sys) ** 3 / 4, nat = sys.atoms.length;
      const V = pts.map((p) => p.V);
      const vmin = Math.min(...V), vmax = Math.max(...V);
      const vs = [...Array(60)].map((_, i) => vmin + ((vmax - vmin) * i) / 59);
      const e0 = f ? f.E0 : Math.min(...pts.map((p) => p.E));
      const h = 1e-3;
      return {
        E: [V.map((v) => v / vexp), pts.map((p) => ((p.E - e0) * 1000) / nat)],
        P: [V.map((v) => v / vexp), pts.map((p) => p.P / 10)],
        fitE: f && [vs.map((v) => v / vexp), vs.map((v) => ((f.curve(v) - f.E0) * 1000) / nat)],
        fitP: f && [vs.map((v) => v / vexp), vs.map((v) => (-(f.curve(v + h) - f.curve(v - h)) / (2 * h)) * RYBOHR3_GPA)],
      };
    };
    const own = curves(pts, system);
    const pinCurves = pins.filter((p) => p.data.pts?.length >= 5).map((p) => ({ p, c: curves(p.data.pts, p.system) }));
    const table = (key, fitKey) => {
      if (!own) return [[]];
      const parts = [own[key], own[fitKey] || [own[key][0], own[key][0].map(() => null)], ...pinCurves.map(({ c }) => c[fitKey])];
      return uPlot.join(parts);
    };
    const series = (pointLabel) => [{ label: 'V/V_exp' },
      { label: pointLabel, stroke: c1, width: 0, paths: () => null, points: { show: true, size: 10, fill: c1, stroke: c1 } },
      { label: 'Birch–Murnaghan', stroke: c2, width: 2, points: { show: false }, spanGaps: true },
      ...pinCurves.map(({ p }) => ({ label: p.label, stroke: css(p.color), width: 1.6, dash: [5, 4], points: { show: false }, spanGaps: true }))];
    const pinKey = pinCurves.map(({ p }) => p.key).join();
    const { a: ra, B: rB } = system.ref;
    // a minimum within one step of the sampled edge is an extrapolation: B₀ and B′ then depend on the few points on one side
    const as = pts.map((p) => Math.cbrt(4 * p.V) * BOHR_ANG);
    const step = as.length > 1 ? (Math.max(...as) - Math.min(...as)) / (as.length - 1) : 0;
    const edge = fit && as.length >= 5 && (fit.a0 < Math.min(...as) + step || fit.a0 > Math.max(...as) - step);
    return (
      <>
        <Tiles items={[
          { label: 'Lattice constant a₀', value: fmt(fit?.a0, 4), unit: ' Å', accent: true, sub: <><Ref r={ra} />{fit ? ` · ${dev(fit.a0, ra)}` : ''}</> },
          { label: 'Bulk modulus B₀', value: fit ? fmt(fit.B0, 1) : '—', unit: ' GPa', accent: true, sub: <><Ref r={rB} />{fit && rB ? ` · ${dev(fit.B0, rB)}` : ''}</> },
          { label: 'B′', value: fit ? fmt(fit.B1, 2) : '—', unit: '', sub: 'typically 4–5' },
        ]} />
        {edge && (
          <div class="notice warn" role="status">
            The minimum (a₀ = {fmt(fit.a0, 3)} Å) lies within one step of the edge of the sampled range
            ({fmt(Math.min(...as), 3)}–{fmt(Math.max(...as), 3)} Å). The fit has few points on that side, so B₀ and B′ are
            uncertain: increase the strain range and run again.
          </div>
        )}
        <div class="card">
          <div class="card-head"><h3>E(V)</h3><span class="hint">volume relative to experiment · energy per atom relative to the minimum</span></div>
          <Plot data={table('E', 'fitE')} rebuildKey={`eos-${!!fit}-${system.id}-${pinKey}`} options={() => ({
            scales: { x: { time: false } },
            axes: [axis('V / V_exp'), axis('E − E₀ (mRy/atom)', { size: 56 })],
            series: series('pw.x'),
          })} />
        </div>
        <div class="card">
          <div class="card-head"><h3>P(V)</h3><span class="hint">points: stress tensor · line: −dE/dV of the fit</span></div>
          <Plot data={table('P', 'fitP')} height={200} rebuildKey={`eosp-${!!fit}-${system.id}-${pinKey}`} options={() => ({
            scales: { x: { time: false } },
            axes: [axis('V / V_exp'), axis('P (GPa)', { size: 56 })],
            series: series('stress'),
          })} />
        </div>
      </>
    );
  },
};
