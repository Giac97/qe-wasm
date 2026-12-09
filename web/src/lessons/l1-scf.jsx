import { LevelDiagram, fmt } from './common.jsx';
import { pwInput, cutoffs, nocc, aBohr, normConserving } from '../systems/index.js';
import { readCube } from '../qe/cube.js';
import { DensitySlice } from '../components/DensitySlice.jsx';

/** Cutoff slider range around the pseudopotentials' recommended values. */
export function ecutControl(sys, label = 'Plane-wave cutoff') {
  const c = cutoffs(sys);
  const step = c.wfc >= 30 ? 5 : 2;
  const lo = Math.max(step * 2, Math.round((c.wfc * 0.5) / step) * step);
  const hi = Math.round((c.wfc * 1.7) / step) * step;
  return { id: 'ecut', label, min: lo, max: hi, step, value: c.wfc, unit: c.ultrasoft ? 'Ry (ρ: 8×)' : 'Ry' };
}

// pp.x: total valence density (plot_num = 0) on the FFT grid, written as a cube file (prefix/outdir: QE defaults, as for pw.x)
const PP_DENSITY = `&inputpp
  plot_num = 0
/
&plot
  iflag = 3, output_format = 6, fileout = 'rho.cube'
/
`;

/** A plane that shows the bonding: (1-10) holds the bond chains of diamond and fcc; (001) holds both ions of rock salt. */
export function slicePlane(sys) {
  const a = aBohr(sys);
  return sys.structure === 'rocksalt'
    ? { plane: { origin: [0, 0, 0], u: [a, 0, 0], v: [0, a, 0] }, title: '(001) plane through both ions · one cubic face' }
    : { plane: { origin: [0, 0, -0.375 * a], u: [a, a, 0], v: [0, 0, a] }, title: '(1-10) plane, which contains the nearest-neighbour bonds' };
}

export default {
  id: 'scf',
  title: 'Your first SCF',
  short: 'Self-consistency, four kinds of bonding',
  level: 'Start here',
  systems: ['Si', 'C', 'Al', 'MgO'],
  // valence-only norm-conserving files: the density maps show the bonding electrons (with the ultrasoft Mg, its 2s2p
  // semicore shells would dominate the MgO picture and put the maximum on the cation)
  controls: (s) => { const sys = normConserving(s); return [
    ecutControl(sys),
    { id: 'k', label: 'k-point grid', min: 1, max: sys.metal ? 12 : 8, step: 1, value: sys.metal ? 8 : 4, fmt: (v) => `${v}×${v}×${v}` },
    { id: 'beta', label: 'Mixing β', min: 0.1, max: 1.0, step: 0.1, value: 0.7 },
    { id: 'nbnd', label: 'Kohn–Sham states', min: nocc(sys) + (sys.metal ? 1 : 0), max: nocc(sys) + 8, step: 1, value: nocc(sys) + 4 },
  ]; },
  template: (v, sys) => pwInput(normConserving(sys), { ecut: v.ecut, k: v.k, beta: v.beta, nbnd: v.nbnd }),
  Guide: () => (
    <>
      <p>
        Density-functional theory replaces the many-electron problem by a set of one-electron
        <b> Kohn–Sham equations</b>. The catch: the effective potential depends on the electron density,
        which itself is built from the solutions.
      </p>
      <div class="eq">[ −½∇² + V<sub>ion</sub> + V<sub>H</sub>[ρ] + V<sub>xc</sub>[ρ] ] ψ<sub>nk</sub> = ε<sub>nk</sub> ψ<sub>nk</sub>
        <br />ρ(r) = Σ<sub>nk</sub> f<sub>nk</sub> |ψ<sub>nk</sub>(r)|²</div>
      <p>
        <code>pw.x</code> therefore iterates: guess ρ → build the potential → solve for ψ → new ρ → <i>mix</i> it with the old one → repeat,
        until the change drops below <code>conv_thr</code>. Press <b>Run</b> and watch the
        <b> estimated SCF accuracy</b> fall by orders of magnitude in the convergence chart.
      </p>
      <p>
        The wavefunctions are expanded in <b>plane waves</b> up to a kinetic-energy cutoff
        (<code>ecutwfc</code>), and the Brillouin zone is sampled on a <b>k-point grid</b>. The core electrons are
        replaced by a <b>pseudopotential</b>. Try all four systems: covalent, metallic and ionic bonding behave differently.
      </p>
      <p>
        After the SCF, a second program, <code>pp.x</code>, writes the converged density ρ(r) to a file. It is drawn as a
        surface of constant density around the atoms (drag the ρ slider) and as a colour map on a plane through the bonds.
        Look for charge piled up <i>between</i> the atoms (covalent), spread almost evenly (metallic), or gathered on one
        kind of atom (ionic).
      </p>
    </>
  ),
  questions: [
    'Compare the number of electrons pw.x reports with the atomic numbers of the atoms in the cell. Where are the missing electrons?',
    'Try mixing β = 0.1 and β = 1.0. How does the number of SCF iterations change? Which system is the most sensitive?',
    'At the same mixing, MgO needs more SCF iterations than Si. What is different about the charge density of an ionic crystal?',
    'In the density map of Si, where is the maximum? Compare diamond: how do bond charge and bond length change?',
    'Which atom in MgO carries the valence electrons? Is that what the formal charges Mg²⁺ O²⁻ suggest?',
    'For Al, pw.x reports a Fermi energy instead of HOMO and LUMO, and needs "smearing". Why does a metal need special treatment?',
    'With extra Kohn–Sham states, read HOMO and LUMO for Si. Is their difference the band gap? (Hint: which k-points were computed?)',
  ],
  steps: (values, sys, input) => [{ label: 'scf', input }, { label: 'density', program: 'pp', input: PP_DENSITY }],
  async execute(ctx) {
    const [run, pp] = await ctx.run([{ label: 'scf', input: ctx.input }, { label: 'density', program: 'pp', input: ctx.stepInput('density', PP_DENSITY) }]);
    const cube = pp.outputs?.['rho.cube'];
    ctx.set({ run, density: cube ? readCube(cube) : null });
  },
  compare: [
    { label: 'Electrons', get: (d) => d.run?.nelec },
    { label: 'SCF iterations', get: (d) => d.run?.scf[0]?.iters },
    { label: 'k-points', get: (d) => d.run?.nks },
    { label: 'HOMO–LUMO / E_F', get: (d) => (d.run?.fermi != null ? `E_F ${fmt(d.run.fermi, 2)} eV` : d.run?.lumo != null ? `${fmt(d.run.lumo - d.run.homo, 2)} eV` : null) },
    { label: 'Wall time', get: (d) => d.run?.wall },
  ],
  View: ({ data, system }) => (
    <>
      {data.density && <DensitySlice cube={data.density} cell={data.density.cell} {...slicePlane(system)}
        atoms={system.atoms.map(([s, x, y, z]) => ({ s, pos: [x, y, z].map((c) => c * aBohr(system)) }))} />}
      <div class="card">
        <div class="card-head"><h3>Kohn–Sham levels at the computed k-points</h3><span class="hint">solid = occupied · dashed = empty</span></div>
        <LevelDiagram run={data.run} />
      </div>
    </>
  ),
};
