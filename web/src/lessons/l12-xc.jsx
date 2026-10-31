import uPlot from 'uplot';
import { Plot, axis, palette } from '../components/Plot.jsx';
import { setParam, setSpeciesFile } from '../qe/input.js';
import { elementOf } from '../qe/elements.js';
import { birchMurnaghan } from '../qe/analysis.js';
import { BOHR_ANG } from '../qe/parse.js';
import { pwInput, aBohr } from '../systems/index.js';
import { Tiles, fmt, Ref, dev } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/**
 * pslibrary 1.0.0 twins: the PBE file is the SSSP 1.3.0 one (downloaded from the mirror), the LDA ('pz') file is generated
 * from the same recipe by tools/gen-pslibrary.py. Only the functional differs. ecut: lattice constants and bulk moduli
 * converged to 0.1% / 1% (native check against 30 Ry for Si and Al, 45 Ry for C).
 */
const TWINS = {
  Si: { lda: 'Si.pz-n-rrkjus_psl.1.0.0.UPF', pbe: 'Si.pbe-n-rrkjus_psl.1.0.0.UPF', ecut: 25 },
  C: { lda: 'C.pz-n-kjpaw_psl.1.0.0.UPF', pbe: 'C.pbe-n-kjpaw_psl.1.0.0.UPF', ecut: 40 },
  Al: { lda: 'Al.pz-n-kjpaw_psl.1.0.0.UPF', pbe: 'Al.pbe-n-kjpaw_psl.1.0.0.UPF', ecut: 25 },
};
const FUNCTIONALS = ['LDA', 'PBE'];

/** The registry entry with the LDA twin as its pseudopotential. */
const withTwin = (sys) => ({ ...sys, species: Object.fromEntries(Object.entries(sys.species).map(([s, [m]]) => [s, [m, TWINS[sys.id].lda]])) });

/** One input per functional: the lesson input (LDA) and the same input with the PBE file. */
function plan(values, sys, input) {
  const pbe = Object.keys(sys.species).reduce((t, s) => setSpeciesFile(t, s, TWINS[sys.id].pbe, elementOf), input);
  return { steps: [{ label: 'LDA', input }, { label: 'PBE', input: pbe }] };
}

/** Birch–Murnaghan fit; all lattices here are fcc, V = a³/4. */
function fitOf(pts) {
  const fit = pts?.length >= 5 ? birchMurnaghan(pts.map((p) => p.V), pts.map((p) => p.E)) : null;
  return fit ? { ...fit, a0: Math.cbrt(4 * fit.V0) * BOHR_ANG } : null;
}

export default {
  id: 'xc',
  title: 'LDA vs PBE',
  short: 'Exchange–correlation functionals',
  level: 'Properties',
  systems: ['Si', 'C', 'Al'],
  controls: (sys) => [
    { id: 'ecut', label: 'Plane-wave cutoff', min: TWINS[sys.id].ecut - 10, max: TWINS[sys.id].ecut + 20, step: 5, value: TWINS[sys.id].ecut, unit: 'Ry (ρ: 8×)' },
    { id: 'k', label: 'k-point grid', min: 2, max: 12, step: 1, value: sys.metal ? 8 : 4, fmt: (v) => `${v}×${v}×${v}` },
    { id: 'n', label: 'Volumes per functional', min: 5, max: 9, step: 1, value: 5 },
    { id: 'range', label: 'Strain range ±', min: 2, max: 6, step: 0.5, value: 3.5, unit: '%' },
  ],
  template: (v, sys) => pwInput(withTwin(sys), { ecut: v.ecut, k: v.k, stress: false, forces: false }),
  Guide: ({ system }) => (
    <>
      <p>
        Kohn–Sham DFT is exact except for one term: the <b>exchange–correlation</b> energy E<sub>xc</sub>[n], which has to be
        approximated. The <b>local density approximation</b> (LDA) takes, at every point, the value for a homogeneous
        electron gas of the same density. The <b>generalised gradient approximation</b> PBE also uses the density gradient |∇n|.
      </p>
      <div class="eq">E<sub>xc</sub><sup>LDA</sup> = ∫ n ε<sub>xc</sub>(n) d³r &nbsp;&nbsp;&nbsp; E<sub>xc</sub><sup>GGA</sup> = ∫ n ε<sub>xc</sub>(n, |∇n|) d³r</div>
      <p>
        <b>Run</b> computes the equation of state of {system.name.toLowerCase()} twice, once with each functional, on the same
        volumes around the experimental lattice constant ({system.ref.a.value} Å), and fits both curves.
      </p>
      <p>
        A pseudopotential is built for one functional, so each run uses its own file. To make sure that the functional is the
        only difference, both come from the same <a href="https://github.com/dalcorso/pslibrary" target="_blank" rel="noreferrer">pslibrary 1.0.0</a> recipe:
        the PBE file is the one in SSSP, the LDA file was generated from the same input with <code>ld1.x</code>.
        The Input tab shows both inputs (they differ in one line). Then run the other materials and compare in the table below.
      </p>
    </>
  ),
  questions: [
    'In which direction does each functional err for the lattice constant? Is the sign the same for all three materials?',
    'LDA tends to "overbind" and PBE to "underbind". How does that show up in the bulk modulus as well?',
    'Absolute total energies with LDA and PBE differ by several Ry. Why is that number meaningless, while energy differences are not?',
    'The experiments are at room temperature and include zero-point vibrations; the calculation has static nuclei. Would correcting for that move the experimental lattice constant up or down?',
    'Lower the cutoff by 10 Ry. Which changes more: a₀ of either functional, or the difference between them?',
  ],
  steps: (values, sys, input) => plan(values, sys, input).steps,
  async execute(ctx) {
    const { n, range } = ctx.values;
    const a0 = aBohr(ctx.system);
    const steps = plan(ctx.values, ctx.system, ctx.input).steps.map((st, k) => (k ? { ...st, input: ctx.stepInput(st.label, st.input) } : st));
    const pts = { LDA: [], PBE: [] };
    for (const [f, step] of steps.entries()) {
      for (let i = 0; i < n; i++) {
        const a = a0 * (1 - range / 100 + (2 * range / 100) * (i / (n - 1)));
        ctx.progress(f * n + i, 2 * n, `${step.label}: a = ${(a * BOHR_ANG).toFixed(3)} Å`);
        const [run] = await ctx.run([{ label: `${step.label} a = ${a.toFixed(3)}`, input: setParam(step.input, 'system', 'celldm(1)', +a.toFixed(4)) }]);
        pts[step.label].push({ a, V: a ** 3 / 4, E: run.energy });
        ctx.set({ pts: { ...pts } });
      }
    }
  },
  compare: [
    { label: 'a LDA (Å)', get: (d) => fmtA(fitOf(d.pts?.LDA)) },
    { label: 'a PBE (Å)', get: (d) => fmtA(fitOf(d.pts?.PBE)) },
    { label: 'a exp. (Å)', get: (d, s) => (d.pts ? String(s.ref.a.value) : null) },
    { label: 'Δa LDA', get: (d, s) => dev(fitOf(d.pts?.LDA)?.a0, s.ref.a) },
    { label: 'Δa PBE', get: (d, s) => dev(fitOf(d.pts?.PBE)?.a0, s.ref.a) },
    { label: 'B LDA / PBE (GPa)', get: (d) => { const l = fitOf(d.pts?.LDA), p = fitOf(d.pts?.PBE); return l && p ? `${fmt(l.B0, 0)} / ${fmt(p.B0, 0)}` : null; } },
  ],
  View: ({ data, system }) => {
    const pts = data.pts || {};
    const fits = Object.fromEntries(FUNCTIONALS.map((f) => [f, fitOf(pts[f])]));
    const { a: ra, B: rB } = system.ref;
    const [c1, c2] = palette();
    const colors = { LDA: c1, PBE: c2 };
    const nat = system.atoms.length;
    // E(a) per functional relative to its own minimum, plus the fitted curve
    const parts = [];
    const series = [{ label: 'a (Å)' }];
    for (const f of FUNCTIONALS) {
      const p = pts[f] || [];
      if (!p.length) continue;
      const fit = fits[f];
      const e0 = fit ? fit.E0 : Math.min(...p.map((x) => x.E));
      parts.push([p.map((x) => x.a * BOHR_ANG), p.map((x) => ((x.E - e0) * 1000) / nat)]);
      series.push({ label: `${f} pw.x`, stroke: colors[f], width: 0, paths: () => null, points: { show: true, size: 9, fill: colors[f], stroke: colors[f] } });
      if (fit) {
        const as = [...Array(60)].map((_, i) => p[0].a + ((p[p.length - 1].a - p[0].a) * i) / 59);
        parts.push([as.map((a) => a * BOHR_ANG), as.map((a) => ((fit.curve(a ** 3 / 4) - fit.E0) * 1000) / nat)]);
        series.push({ label: `${f} fit`, stroke: colors[f], width: 2, points: { show: false }, spanGaps: true });
      }
    }
    const table = parts.length ? uPlot.join(parts) : [[]];
    const tile = (f) => {
      const fit = fits[f];
      return [
        { label: `a₀ ${f}`, value: fmt(fit?.a0, 4), unit: ' Å', accent: true, sub: fit ? `${dev(fit.a0, ra)} vs exp.` : <Ref r={ra} /> },
        { label: `B₀ ${f}`, value: fit ? fmt(fit.B0, 1) : '—', unit: ' GPa', sub: fit && rB ? `${dev(fit.B0, rB)} vs exp.` : rB ? <Ref r={rB} /> : 'no reference value' },
      ];
    };
    return (
      <>
        <Tiles items={[...tile('LDA'), ...tile('PBE'),
          { label: 'Experiment', value: ra.value, unit: ' Å', sub: <><Ref r={ra} />{rB ? <> · B {rB.value} GPa</> : ''}</> },
        ]} />
        <div class="card">
          <div class="card-head"><h3>E(a), LDA and PBE</h3><span class="hint">each curve relative to its own minimum · dashed line: experiment</span></div>
          <Plot data={table} rebuildKey={`xc-${system.id}-${series.length}`} empty={parts.length ? null : 'Run to compute both equations of state'} options={() => ({
            scales: { x: { time: false } },
            axes: [axis('lattice constant a (Å)'), axis('E − E_min (mRy/atom)', { size: 56 })],
            series,
            hooks: {
              drawClear: [(u) => {
                const x = u.valToPos(ra.value, 'x', true);
                if (!(x >= u.bbox.left && x <= u.bbox.left + u.bbox.width)) return;
                const g = u.ctx;
                g.save();
                g.strokeStyle = css('--muted');
                g.setLineDash([6, 4]);
                g.beginPath(); g.moveTo(x, u.bbox.top); g.lineTo(x, u.bbox.top + u.bbox.height); g.stroke();
                g.restore();
              }],
            },
          })} />
        </div>
      </>
    );
  },
};

const fmtA = (fit) => (fit ? fmt(fit.a0, 3) : null);
