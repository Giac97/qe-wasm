import { moleculeDeck } from './decks.js';
import { pwInput, cutoffs, aBohr } from '../systems/index.js';
import { setCard } from '../qe/input.js';
import { harmonicModes } from '../qe/linalg.js';
import { Tiles, fmt, Ref } from './common.jsx';

const BOHR = 0.529177210903;
// displacements actually computed (atom, axis); the last atom's columns follow from the translational sum rule,
// and axes not listed only produce rigid motions (planar H₂O in xy, CO along x) — see docs/PLAN.md, M6
const DISPLACEMENTS = { H2O: [[0, 0], [0, 1], [1, 0], [1, 1]], CO: [[0, 0]], Si: [[0, 0], [0, 1], [0, 2]], C: [[0, 0], [0, 1], [0, 2]] };
const START = { H2O: [['O', 0, 0, 0], ['H', 0.97, 0, 0], ['H', -0.26, 0.94, 0]], CO: [['C', 0, 0, 0], ['O', 1.13, 0, 0]] };

const isMolecule = (sys) => !!sys.molecule;

function crystalInput(sys, positions) {
  const base = pwInput(sys, { ecut: cutoffs(sys).wfc, k: 4, conv: '1.0d-10' });
  if (!positions) return base;
  return setCard(base, 'ATOMIC_POSITIONS', 'ATOMIC_POSITIONS (angstrom)\n' + positions.map((p) => `  ${p.s.padEnd(2)}  ${[p.x, p.y, p.z].map((x) => x.toFixed(8).padStart(13)).join('  ')}`).join('\n'));
}

export default {
  id: 'vibrations',
  title: 'Vibrations',
  short: 'Frozen phonons and normal modes',
  level: 'Dynamics',
  systems: ['H2O', 'CO', 'Si', 'C'],
  controls: [
    { id: 'delta', label: 'Displacement δ', min: 0.005, max: 0.04, step: 0.005, value: 0.01, unit: 'Å' },
  ],
  template: (v, sys) => (isMolecule(sys)
    ? moleculeDeck(sys, START[sys.id], { calc: 'relax', ecut: 30, conv: '1.0d-10', control: ['forc_conv_thr = 1.0d-4'] })
    : crystalInput(sys)),
  Guide: () => (
    <>
      <p>
        Near equilibrium the energy is quadratic in the displacements u of the nuclei: E = E₀ + ½ Σ Φ<sub>ij</sub> u<sub>i</sub> u<sub>j</sub>.
        The force-constant matrix Φ is the derivative of the forces: displace one atom by ±δ, compute the Hellmann–Feynman forces on all
        atoms, and take the difference — the <b>frozen-phonon</b> (finite-difference) method, no special code needed.
      </p>
      <div class="eq">Φ<sub>ij</sub> = −[F<sub>i</sub>(+δ<sub>j</sub>) − F<sub>i</sub>(−δ<sub>j</sub>)] / 2δ <br />
        det( Φ<sub>ij</sub>/√(m<sub>i</sub>m<sub>j</sub>) − ω² ) = 0</div>
      <p>
        Molecules are relaxed first. Symmetry and the <b>translational sum rule</b> (moving everything rigidly gives no force) reduce the
        work: water needs 8 displaced calculations instead of 18. For the crystals, the two-atom cell gives the phonons at Γ: three
        acoustic modes at zero and the optical mode, where the two sublattices vibrate against each other — the line seen in Raman spectra.
      </p>
      <p>Click a mode in the table to animate it.</p>
    </>
  ),
  questions: [
    'How many modes are (near) zero for H₂O, CO and the crystals? Which motions are they?',
    'Water has three vibrations: assign them (bend, symmetric and asymmetric stretch) from the animations. Which is lowest, and why?',
    'Change δ from 0.005 to 0.04 Å. Which frequencies are sensitive, and why does a too-small δ also hurt?',
    'Why is the optical phonon of diamond so much higher than that of silicon? Think about mass and bond stiffness.',
  ],
  async execute(ctx) {
    const sys = ctx.system;
    const delta = ctx.values.delta;
    const disp = DISPLACEMENTS[sys.id];
    const total = 2 * disp.length + (isMolecule(sys) ? 1 : 0);
    let eq, masses, cell = null, step = 0;
    if (isMolecule(sys)) {
      ctx.progress(step++, total, 'relax to equilibrium');
      const [relax] = await ctx.run([{ label: 'relax', input: ctx.input }]);
      const last = relax.trajectory[relax.trajectory.length - 1];
      eq = last ? last.atoms.map((a) => ({ ...a })) : START[sys.id].map(([s, x, y, z]) => ({ s, x, y, z }));
      masses = relax.masses;
    } else {
      const a = aBohr(sys) * BOHR;
      eq = sys.atoms.map(([s, x, y, z]) => ({ s, x: x * a, y: y * a, z: z * a }));
      cell = [[-0.5, 0, 0.5], [0, 0.5, 0.5], [-0.5, 0.5, 0]].map((v) => v.map((x) => x * a));
    }
    const n = eq.length;
    const H = Array.from({ length: 3 * n }, () => Array(3 * n).fill(0));
    const dBohr = delta / BOHR;
    for (const [atom, axis] of disp) {
      const forces = [];
      for (const sign of [+1, -1]) {
        const pos = eq.map((p, i) => (i === atom ? { ...p, [['x', 'y', 'z'][axis]]: p[['x', 'y', 'z'][axis]] + sign * delta } : p));
        const input = isMolecule(sys)
          ? moleculeDeck(sys, pos, { ecut: 30, conv: '1.0d-10' })
          : crystalInput(sys, pos);
        ctx.progress(step++, total, `atom ${atom + 1} ${'xyz'[axis]} ${sign > 0 ? '+' : '−'}${delta} Å`);
        const [r] = await ctx.run([{ label: `${eq[atom].s}${atom + 1} ${'xyz'[axis]}${sign > 0 ? '+' : '−'}`, input }]);
        if (!r.atomForces) throw new Error('pw.x printed no forces');
        forces.push(r.atomForces.flat());
        masses ||= r.masses;
      }
      const col = 3 * atom + axis;
      for (let i = 0; i < 3 * n; i++) H[i][col] = -(forces[0][i] - forces[1][i]) / (2 * dBohr);
    }
    // translational sum rule: the last atom's columns make every row sum to zero
    for (let c = 0; c < 3; c++) {
      if (!disp.some(([, ax]) => ax === c)) continue;
      for (let i = 0; i < 3 * n; i++) {
        let s = 0;
        for (let b = 0; b < n - 1; b++) s += H[i][3 * b + c];
        H[i][3 * (n - 1) + c] = -s;
      }
    }
    const m = eq.map((p) => masses[p.s]);
    const modes = harmonicModes(H, m);
    ctx.set({ eq, cell, modes, nAtoms: n });
  },
  compare: [
    { label: 'Highest mode (cm⁻¹)', get: (d) => (d.modes ? fmt(d.modes[d.modes.length - 1].cm, 0) : null) },
    { label: 'Vibrational modes', get: (d) => (d.modes ? d.modes.filter((x) => x.cm > 300).map((x) => fmt(x.cm, 0)).join(', ') : null) },
  ],
  View: VibrationsView,
};

function VibrationsView({ data, system, update }) {
  if (!data.modes) return <div class="card"><div class="card-head"><h3>Normal modes</h3></div><div class="plot" style={{ minHeight: 120 }}><div class="plot-empty">Run to compute the vibrational frequencies</div></div></div>;
  // rigid motions: 3 translations, plus 3 rotations for a molecule (2 for a linear one); crystals: 3 acoustic modes at Γ
  const rigid = isMolecule(system) ? (isLinear(data.eq) ? 5 : 6) : 3;
  const modes = data.modes.map((md, i) => ({ ...md, i, kind: i < rigid ? (isMolecule(system) ? 'translation / rotation' : 'acoustic (Γ)') : isMolecule(system) ? 'vibration' : 'optical (Γ)' }));
  const vib = modes.filter((md) => md.i >= rigid);
  const ref = system.ref?.modes || system.ref?.stretch;
  const animate = (md) => update({ frames: modeFrames(data.eq, md, data.cell, isMolecule(system) ? 0.18 : 0.12), selected: md.i });
  return (
    <>
      <Tiles items={[
        { label: isMolecule(system) ? 'Vibrations' : 'Optical phonon at Γ', value: vib.map((x) => fmt(x.cm, 0)).filter((v, i, a) => a.indexOf(v) === i).join(' / '), unit: ' cm⁻¹', accent: true, wide: true,
          sub: ref ? <Ref r={ref} /> : 'no verified experimental value in the app' },
        { label: 'Highest frequency', value: fmt(vib[vib.length - 1].thz, 2), unit: ' THz' },
      ]} />
      <div class="card">
        <div class="card-head"><h3>Normal modes</h3><span class="hint">click a mode to animate it</span></div>
        <div class="table-wrap"><table class="compare modes">
          <thead><tr><th>#</th><th>Frequency (cm⁻¹)</th><th>THz</th><th>Character</th></tr></thead>
          <tbody>
            {modes.map((md) => (
              <tr class={(md.i === data.selected ? 'current ' : '') + (md.i < rigid ? 'rigid' : '')} onClick={() => animate(md)} style={{ cursor: 'pointer' }}>
                <td>{md.i + 1}</td><td>{Math.abs(md.cm) < 1 ? '0' : md.cm < 0 ? `${fmt(-md.cm, 0)}i` : fmt(md.cm, 0)}</td><td>{fmt(Math.abs(md.thz), 2)}</td><td>{md.kind}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}

/** Animation of a normal mode: 24 frames of the equilibrium structure eq displaced by amp (Å, for display only). */
export function modeFrames(eq, md, cell, amp) {
  return Array.from({ length: 24 }, (_, f) => {
    const s = amp * Math.sin((2 * Math.PI * f) / 24);
    return {
      cell: cell || [[12, 0, 0], [0, 12, 0], [0, 0, 12]], periodic: !!cell,
      atoms: eq.map((p, a) => ({ s: p.s, x: p.x + s * md.displacement[a][0], y: p.y + s * md.displacement[a][1], z: p.z + s * md.displacement[a][2] })),
    };
  });
}

/** All atoms on one line (within 1e-3 Å)? */
export function isLinear(atoms) {
  if (atoms.length < 3) return true;
  const p = atoms.map((a) => [a.x, a.y, a.z]);
  const u = p[1].map((x, i) => x - p[0][i]);
  return p.slice(2).every((q) => {
    const w = q.map((x, i) => x - p[0][i]);
    const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    return Math.hypot(...c) / Math.hypot(...u) < 1e-3;
  });
}
