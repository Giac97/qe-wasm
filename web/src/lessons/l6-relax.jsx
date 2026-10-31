import { Plot, axis, palette, logValues } from '../components/Plot.jsx';
import { structuresFromRun } from '../qe/structure.js';
import { RY_EV } from '../qe/parse.js';
import { moleculeInput, moleculeGeometry } from '../systems/index.js';
import { Tiles, fmt, Ref } from './common.jsx';

const startNames = (mol) => Object.keys(mol.starts);
const bondName = (mol) => `${Object.keys(mol.species)[0]}–H`;
const angleName = (mol) => `H–${Object.keys(mol.species)[0]}–H`;

function finalGeometry(run) {
  const geo = run ? structuresFromRun(run, false) : [];
  return geo.length ? moleculeGeometry(geo[geo.length - 1]) : null;
}

export default {
  id: 'relax',
  title: 'Relaxing a molecule',
  short: 'Forces, BFGS and molecular shape',
  level: 'Structure',
  systems: ['H2O', 'NH3', 'CH4'],
  controls: (mol) => [
    { id: 'start', label: 'Starting geometry', type: 'select', options: startNames(mol), value: 0 },
    { id: 'ecut', label: 'Plane-wave cutoff', min: 30, max: 60, step: 5, value: 40, unit: 'Ry (ρ: 8×)' },   // H₂O: O–H within 0.003 Å of the 60 Ry value
  ],
  template: (v, mol) => moleculeInput(mol, { ecut: v.ecut, start: startNames(mol)[v.start] }),
  structureFromRun: true,
  Guide: () => (
    <>
      <p>
        The <b>Hellmann–Feynman theorem</b> gives the force on each nucleus directly from the self-consistent density:
        F<sub>I</sub> = −∂E/∂R<sub>I</sub>. With <code>calculation = 'relax'</code>, <code>pw.x</code> alternates SCF
        cycles with ionic steps of the <b>BFGS</b> quasi-Newton algorithm until all forces are below <code>forc_conv_thr</code>.
      </p>
      <p>
        A plane-wave code needs periodicity, so a molecule sits in a large box (here 12 bohr ≈ 6.4 Å) and computes with only the
        Γ point. <code>assume_isolated = 'mt'</code> removes the electrostatic interaction with periodic images.
        O, N and C use <b>ultrasoft</b> pseudopotentials, which is why <code>ecutrho</code> is 8× <code>ecutwfc</code>.
      </p>
      <p>
        Water, ammonia and methane have 2, 1 and 0 lone pairs on the central atom: compare their angles. Some starting
        geometries are traps — find out which. <b>Run</b>, then scrub through the trajectory with the slider under the structure.
      </p>
    </>
  ),
  questions: [
    'Order the three molecules by bond angle. How does the number of lone pairs explain it (VSEPR)? How well does LDA reproduce the trend?',
    'Water: start "exactly linear". Does the molecule bend? Why not — is the linear molecule a minimum? Then try "almost linear".',
    'Ammonia: relax the "distorted pyramid", 📌 pin it, then start "exactly planar". The planar molecule stays planar but higher in energy: it is the transition state of the umbrella inversion. What is the barrier?',
    'Methane: start "squashed". Why does the optimiser restore the perfect tetrahedron, when water and ammonia from symmetric starts stayed stuck?',
    'Plot the force against the BFGS step: why does convergence speed up close to the minimum?',
  ],
  async execute(ctx) {
    const [run] = await ctx.run([{ label: 'relax', input: ctx.input }]);
    ctx.set({ run, start: startNames(ctx.system)[ctx.values.start] });
  },
  pin: (data, values, mol) => `${mol.formula} · ${data.start}`,
  compare: [
    { label: 'Start', get: (d) => d.start },
    { label: 'Bond (Å)', get: (d) => { const g = finalGeometry(d.run); return g ? fmt(g.bond, 3) : null; } },
    { label: 'Angle (°)', get: (d) => { const g = finalGeometry(d.run); return g ? fmt(g.angle, 1) : null; } },
    { label: 'Experiment', get: (d, m) => `${m.ref.angle.value}°` },
    { label: 'Final E (Ry)', get: (d) => (d.run?.finalEnergy != null ? fmt(d.run.finalEnergy, 5) : null) },
  ],
  View: ({ data, system: mol, pins = [] }) => {
    const run = data.run;
    // energy differences to pinned runs of the same molecule (e.g. an inversion barrier)
    const diffs = run?.finalEnergy != null
      ? pins.filter((p) => p.system?.id === mol.id && p.data.run?.finalEnergy != null)
        .map((p) => ({ label: `E − E(${p.data.start})`, value: fmt((run.finalEnergy - p.data.run.finalEnergy) * RY_EV * 1000, 1), unit: ' meV', sub: `relative to the pinned run`, accent: true }))
      : [];
    const g = finalGeometry(run);
    const e = run?.scf.map((s) => s.energy) || [];
    const [c1, c2] = palette();
    return (
      <>
        <Tiles items={[
          { label: `${bondName(mol)} bond`, value: g ? fmt(g.bond, 3) : '—', unit: ' Å', accent: true, sub: 'mean over the bonds; no verified experimental value in the app yet' },
          { label: `${angleName(mol)} angle`, value: g ? fmt(g.angle, 1) : '—', unit: '°', accent: true, sub: <Ref r={mol.ref.angle} /> },
          run && { label: 'BFGS steps', value: run.trajectory.length, unit: '', sub: run.bfgsConverged ? 'converged' : 'not converged' },
          run?.finalEnergy != null && { label: 'Final energy', value: fmt(run.finalEnergy, 5), unit: ' Ry' },
          ...diffs,
        ]} />
        <div class="card">
          <div class="card-head"><h3>Relaxation path</h3><span class="hint">energy relative to the final geometry · force on log scale</span></div>
          <Plot
            data={[e.map((_, i) => i), e.map((x) => (x - e[e.length - 1]) * RY_EV * 1000), run?.forces.map((f) => Math.max(f, 1e-6)) || []]}
            rebuildKey={`relax-${mol.id}`}
            options={() => ({
              scales: { x: { time: false }, f: { distr: 3 } },
              axes: [axis('ionic step'), axis('E − E_final (meV)', { size: 56 }),
                axis('|F| (Ry/bohr)', { scale: 'f', side: 1, size: 64, grid: { show: false }, values: logValues })],
              series: [{ label: 'step' }, { label: 'energy', stroke: c1, width: 2, points: { size: 7, fill: c1 } },
                { label: 'total force', scale: 'f', stroke: c2, width: 2, points: { size: 7, fill: c2 } }],
            })}
          />
        </div>
      </>
    );
  },
};
