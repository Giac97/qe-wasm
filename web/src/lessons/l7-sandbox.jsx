import { useState } from 'preact/hooks';
import uPlot from 'uplot';
import { LevelDiagram, Tiles, fmt } from './common.jsx';
import { BandsView, analyse, projectionsOf } from './l5-bands.jsx';
import { readCube } from '../qe/cube.js';
import { DensitySlice } from '../components/DensitySlice.jsx';
import { symbolOfZ } from '../qe/elements.js';
import { Plot, axis, palette, logValues } from '../components/Plot.jsx';
import { DEFAULT_STATE, catalogue, generate, readHeader, stepsFor } from '../sandbox/builder.js';
import { pseudoLibrary } from '../engine/engine.js';
import { readOutputXml } from '../qe/xml.js';
import { splitSteps } from '../qe/workflow.js';
import { birchMurnaghan, pathFromKpoints } from '../qe/analysis.js';
import { RY_EV } from '../qe/parse.js';
import { estimate } from '../sandbox/cost.js';
import { IRView, irExtras, runInfrared } from './l14-ir.jsx';
import { displacedInput } from '../qe/ir.js';

// the library index, cached once loaded, so that blocked() can stay synchronous
let LIBRARY = null;
pseudoLibrary().then((l) => { LIBRARY = l; });

const BOHR = 0.529177210903;
const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

export default {
  id: 'sandbox',
  title: 'Sandbox',
  short: 'Build anything, or write pw.x input yourself',
  level: 'Free play',
  controls: [],
  sandbox: true,
  structureFromRun: true,
  // the initial input comes from the guided builder (bundled LDA pseudopotentials only, so it is synchronous)
  template: () => generate(DEFAULT_STATE, catalogue(null)).input,
  Guide: () => (
    <>
      <p>
        This is the full serial <code>pw.x</code> — the same Fortran code you would run on a cluster, compiled to
        WebAssembly and running in a background thread of your browser. Nothing is sent to a server.
      </p>
      <p>
        <b>Guided</b> mode builds the input for you: pick a crystal prototype or a molecule (or import a <code>.cif</code>,{' '}
        <code>.xyz</code> or POSCAR file), a task and an accuracy, and watch the cost estimate. <b>Expert</b> mode is a plain
        editor for any <code>pw.x</code> input — switching to it keeps the generated input as a starting point.
      </p>
      <p>
        Pseudopotentials: the bundled LDA set, the SSSP 1.3 PBE library (downloaded on demand) or your own <code>.UPF</code> files.
        You have one CPU core and at most 4 GB of memory: keep systems small.
      </p>
    </>
  ),
  questions: [],
  downloadExtras: (data, v, sys, input) => (data.task === 'ir' ? irExtras(data, input) : null),
  // every input of the task, for "Download .zip" before running (an IR spectrum's displaced runs exist only after the relaxation)
  downloadSteps: (v, sys, input) => {
    const h = readHeader(input);
    if (!h?.intact) return splitSteps(input);
    const plan = stepsFor(generate(h.state, catalogue(LIBRARY)));
    return plan.jobs || plan.steps.map((st, k) => (k ? st : { ...st, input }));
  },
  // a builder input that cannot run yet carries "! not runnable" lines; builder jobs estimated as too heavy are blocked too
  blocked: (input) => {
    const m = /^! not runnable: (.*)$/m.exec(input);
    if (m) return m[1];
    const h = readHeader(input);
    if (!h?.intact) return null;
    const g = generate(h.state, catalogue(LIBRARY));
    const est = g.input ? estimate(g) : null;
    return est?.block ? `Estimated ${est.label} and ${est.memLabel}: too heavy for a browser. Lower the accuracy, or use Expert mode to run it anyway.` : null;
  },
  async execute(ctx) {
    const h = readHeader(ctx.input);
    if (!h?.intact) {
      // expert input: one input, or a workflow of steps sharing outdir
      const steps = splitSteps(ctx.input);
      if (steps.length > 1) ctx.progress(0, steps.length, steps.map((st) => st.label).join(' → '));
      const runs = await ctx.run(steps);
      ctx.set(expertResult(steps, runs));
      return;
    }
    const gen = generate(h.state, catalogue(await pseudoLibrary()));
    if (gen.task === 'bands') {
      const { steps, path } = stepsFor(gen);
      ctx.progress(0, 3, steps.map((s) => s.label).join(' → '));
      const [scf, dosRun, bnd] = await ctx.run(steps);
      const x = readOutputXml(dosRun.xml);
      const metal = gen.meta.metal;
      const d = { path, bands: bnd.bands, nocc: Math.round(scf.nelec / 2), metal, fermi: x.fermi ?? scf.fermi,
        dosSource: { eigs: x.eigenvalues, weights: x.weights, spinFactor: x.spinFactor, grid: gen.meta.kpts.map((n) => Math.min(2 * n, 16)).join('×') + ' grid', nelec: x.nelec } };
      ctx.set({ task: 'bands', run: scf, ...d, result: analyse(d) });
    } else if (gen.task === 'eos') {
      const { jobs, factors } = stepsFor(gen);
      const v0 = Math.abs(det(gen.structure.cell));
      const pts = [];
      for (let i = 0; i < jobs.length; i++) {
        ctx.progress(i, jobs.length, jobs[i].label);
        const [run] = await ctx.run([jobs[i]]);
        pts.push({ V: v0 * factors[i] ** 3, E: run.energy, P: run.pressure });
        ctx.set({ task: 'eos', pts: [...pts], nat: gen.meta.nat });
      }
    } else if (gen.task === 'ir') {
      const start = gen.structure.atoms.map((a) => ({ ...a }));
      ctx.set({ task: 'ir', ...(await runInfrared(ctx, ctx.input, (pos) => displacedInput(ctx.input, pos), start)) });
    } else {
      // the task, plus a pp.x step if the builder asks for a visualisation
      const { steps, viz } = stepsFor(gen);
      const runs = await ctx.run(steps.map((st, k) => (k ? st : { ...st, input: ctx.input })));
      const cube = Object.entries(runs[1]?.outputs || {}).find(([n]) => n.endsWith('.cube'));
      // orbitals and spin densities are concentrated in small lobes: start the isosurface lower than for ρ
      ctx.set({ task: gen.task, run: runs[0], density: cube ? readCube(cube[1]) : null, vizLabel: viz ? steps[1].label : null, isoStart: viz === 'density' ? 0.6 : 0.2 });
    }
  },
  View: (props) => (
    <>
      {props.data.density && <VizSlice cube={props.data.density} label={props.data.vizLabel} />}
      <SandboxView {...props} />
    </>
  ),
};

const PLANES = { ab: [0, 1, 2], ac: [0, 2, 1], bc: [1, 2, 0] };

/**
 * A cut through the cell for a pp.x result: spanned by two cell vectors, through the centre of the atoms, so that the
 * structure sits in the middle. The plane can be turned (an orbital may have a node in one of them, e.g. the H₂O HOMO).
 */
function VizSlice({ cube, label }) {
  const [which, setWhich] = useState('ab');
  const atoms = cube.atoms.map((x) => ({ s: symbolOfZ(x.Z), pos: x.pos }));
  const [i, j] = PLANES[which];
  const u = cube.cell[i], v = cube.cell[j];
  const c = [0, 1, 2].map((d) => atoms.reduce((s, x) => s + x.pos[d], 0) / Math.max(atoms.length, 1));
  const origin = c.map((x, d) => x - (u[d] + v[d]) / 2);
  const heading = /orbital|ψ/i.test(label || '') ? 'Orbital |ψ|²' : /spin/i.test(label || '') ? 'Spin density' : 'Valence electron density';
  return <DensitySlice cube={cube} cell={cube.cell} atoms={atoms} plane={{ origin, u, v }} heading={heading}
    title={`${label || 'pp.x'} · cut through the atoms' centre`}
    extra={<div class="view-toggle" style={{ marginLeft: '8px' }}>{Object.keys(PLANES).map((p) => (
      <button class={which === p ? 'on' : ''} onClick={() => setWhich(p)} title={`plane spanned by the cell vectors ${p[0]} and ${p[1]}`}>{p}</button>))}</div>} />;
}

/** Result of a sandbox run, by task. */
function SandboxView({ data, pins, update }) {
  if (data.task === 'ir') return <IRView data={data} system={null} update={update} />;
  if (data.task === 'bands') return <BandsView data={data} system={null} pins={pins} />;
  if (data.task === 'eos') return <EosResult data={data} />;
  if ((data.task === 'relax' || data.task === 'vc-relax' || data.run?.trajectory.length) && data.run?.scf.length > 1) return <RelaxResult run={data.run} />;
  return (
    <div class="card">
      <div class="card-head"><h3>Kohn–Sham levels</h3><span class="hint">last eigenvalue printout</span></div>
      <LevelDiagram run={data.run} />
    </div>
  );
}

const calcOf = (input) => /calculation\s*=\s*['"](\w[\w-]*)['"]/i.exec(input)?.[1].toLowerCase() || 'scf';

/**
 * Result of an expert input. A workflow with a 'bands' step is shown as a band structure (plus the DOS of an 'nscf' step,
 * and the PDOS / orbital character of projwfc.x steps that follow nscf / bands); a pp.x cube file as a density isosurface;
 * anything else as the last pw.x run.
 */
function expertResult(steps, runs) {
  const kinds = steps.map((st) => (st.program && st.program !== 'pw' ? st.program : calcOf(st.input)));
  const pwRuns = runs.filter((_, i) => !steps[i].program || steps[i].program === 'pw');
  const cube = runs.flatMap((r) => Object.entries(r.outputs || {})).find(([name]) => name.endsWith('.cube'));
  const density = cube ? readCube(cube[1]) : null;
  const ib = kinds.lastIndexOf('bands'), bnd = runs[ib];
  if (ib < 0 || !bnd?.bands?.e.length || bnd.bands.k.length < 2) return { task: 'expert', run: pwRuns[pwRuns.length - 1], density };
  const scf = runs[kinds.indexOf('scf')] || runs[0];
  const inscf = kinds.lastIndexOf('nscf'), nscf = runs[inscf];
  const x = nscf?.xml ? readOutputXml(nscf.xml) : null;
  const fermi = x?.fermi ?? scf.fermi;
  const metal = scf.homo == null && fermi != null;   // smearing (or no gap reported): treat as a metal
  const after = (i) => (kinds[i + 1] === 'projwfc' ? runs[i + 1] : null);
  const d = { path: pathFromKpoints(bnd.bands.k), bands: bnd.bands, nocc: Math.round(scf.nelec / 2), metal, fermi,
    dosSource: x ? { eigs: x.eigenvalues, weights: x.weights, spinFactor: x.spinFactor, grid: `${x.eigenvalues.length} irreducible k-points`, nelec: x.nelec } : null,
    pdos: x ? projectionsOf(after(inscf), x.eigenvalues.length) : null, fat: projectionsOf(after(ib), bnd.bands.k.length) };
  return { task: 'bands', run: scf, ...d, result: analyse(d), density };
}

function RelaxResult({ run }) {
  const e = run.scf.map((s) => s.energy);
  const [c1, c2] = palette();
  return (
    <>
      <Tiles items={[
        { label: 'Ionic steps', value: run.trajectory.length, unit: '', sub: run.bfgsConverged ? 'BFGS converged' : 'not converged', accent: true },
        run.finalEnergy != null && { label: 'Final energy', value: fmt(run.finalEnergy, 5), unit: ' Ry' },
        { label: 'Energy gained', value: fmt((e[0] - e[e.length - 1]) * RY_EV * 1000, 1), unit: ' meV' },
      ]} />
      <div class="card">
        <div class="card-head"><h3>Relaxation path</h3><span class="hint">energy relative to the last step · force on log scale</span></div>
        <Plot
          data={[e.map((_, i) => i), e.map((x) => (x - e[e.length - 1]) * RY_EV * 1000), run.forces.map((f) => Math.max(f, 1e-6))]}
          rebuildKey="sandbox-relax"
          options={() => ({
            scales: { x: { time: false }, f: { distr: 3 } },
            axes: [axis('ionic step'), axis('E − E_last (meV)', { size: 56 }), axis('|F| (Ry/bohr)', { scale: 'f', side: 1, size: 64, grid: { show: false }, values: logValues })],
            series: [{ label: 'step' }, { label: 'energy', stroke: c1, width: 2, points: { size: 7, fill: c1 } },
              { label: 'total force', scale: 'f', stroke: c2, width: 2, points: { size: 7, fill: c2 } }],
          })}
        />
      </div>
    </>
  );
}

function EosResult({ data }) {
  const pts = data.pts || [];
  const bohr3 = BOHR ** 3;
  const fit = pts.length >= 5 ? birchMurnaghan(pts.map((p) => p.V / bohr3), pts.map((p) => p.E)) : null;
  const [c1, c2] = palette();
  let table = [[]];
  if (pts.length) {
    const V = pts.map((p) => p.V), E0 = fit ? fit.E0 : Math.min(...pts.map((p) => p.E));
    const own = [V, pts.map((p) => ((p.E - E0) * 1000) / data.nat)];
    if (fit) {
      const vs = [...Array(60)].map((_, i) => V[0] + ((V[V.length - 1] - V[0]) * i) / 59);
      table = uPlot.join([own, [vs, vs.map((v) => ((fit.curve(v / bohr3) - fit.E0) * 1000) / data.nat)]]);
    } else table = [...own, V.map(() => null)];
  }
  return (
    <>
      <Tiles items={[
        { label: 'Equilibrium volume', value: fit ? fmt(fit.V0 * bohr3, 2) : '—', unit: ' Å³', accent: true, sub: 'per cell' },
        { label: 'Bulk modulus B₀', value: fit ? fmt(fit.B0, 1) : '—', unit: ' GPa', accent: true },
        { label: 'B′', value: fit ? fmt(fit.B1, 2) : '—', unit: '' },
      ]} />
      <div class="card">
        <div class="card-head"><h3>E(V)</h3><span class="hint">uniform scaling of the cell · energy per atom relative to E₀</span></div>
        <Plot data={table} rebuildKey={`sandbox-eos-${!!fit}`} options={() => ({
          scales: { x: { time: false } },
          axes: [axis('V (Å³)'), axis('E − E₀ (mRy/atom)', { size: 56 })],
          series: [{ label: 'V' }, { label: 'pw.x', stroke: c1, width: 0, paths: () => null, points: { show: true, size: 10, fill: c1, stroke: c1 } },
            { label: 'Birch–Murnaghan', stroke: c2, width: 2, points: { show: false }, spanGaps: true }],
        })} />
      </div>
    </>
  );
}

