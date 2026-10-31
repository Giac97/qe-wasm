import { Plot, axis, palette } from '../components/Plot.jsx';
import { moleculeDeck } from './decks.js';
import { structuresFromRun } from '../qe/structure.js';
import { RY_EV } from '../qe/parse.js';
import { Tiles, fmt, Ref } from './common.jsx';

const AU_FS = 4.8378e-2;            // pw.x MD time unit: 1 Rydberg a.u. = 4.8378e-17 s (PW/Doc/INPUT_PW.def, "dt")
const C_CM_FS = 2.99792458e-5;      // speed of light in cm/fs
const DTS = [10, 20, 40];
const START = { H2O: [['O', 0, 0, 0], ['H', 0.957, 0, 0], ['H', -0.240, 0.927, 0]], CO: [['C', 0, 0, 0], ['O', 1.17, 0, 0]] };

/**
 * Vibrational frequency of a diatomic from the bond length vs. time. Successive extrema (maxima and minima) are half a
 * period apart; each extremum is located with a parabola through the three samples around it, since the time step is
 * only ~1/16 of a period.
 */
function diatomicFrequency(times, r) {
  const ext = [];
  for (let i = 1; i < r.length - 1; i++) {
    const a = r[i - 1], b = r[i], c = r[i + 1];
    if ((b > a && b >= c) || (b < a && b <= c)) {
      const den = a - 2 * b + c;
      const shift = den ? (0.5 * (a - c)) / den : 0;   // in units of the step
      ext.push(times[i] + shift * (times[i + 1] - times[i]));
    }
  }
  if (ext.length < 2) return null;
  const half = (ext[ext.length - 1] - ext[0]) / (ext.length - 1);   // fs
  return 1 / (2 * half * C_CM_FS);
}

export default {
  id: 'md',
  title: 'Molecular dynamics',
  short: 'Newton’s equations on the DFT surface',
  level: 'Dynamics',
  systems: ['H2O', 'CO'],
  structureFromRun: true,
  controls: [
    { id: 'T', label: 'Initial temperature', min: 100, max: 1000, step: 100, value: 300, unit: 'K' },
    { id: 'dt', label: 'Time step', type: 'select', options: DTS.map((d) => `${d} a.u. (${(d * AU_FS).toFixed(2)} fs)`), value: 1 },
    { id: 'n', label: 'Number of steps', min: 10, max: 40, step: 2, value: 24 },
  ],
  template: (v, mol) => moleculeDeck(mol, START[mol.id], {
    calc: 'md', box: 10, ecut: 25,
    control: [`dt = ${DTS[v.dt]}`, `nstep = ${v.n}`],
    system: ['nosym = .true.'],
    ions: ["ion_temperature = 'initial'", `tempw = ${v.T}`],
  }),
  Guide: () => (
    <>
      <p>
        <b>Born–Oppenheimer molecular dynamics</b>: at every step <code>pw.x</code> solves the electronic problem self-consistently,
        takes the Hellmann–Feynman forces, and moves the nuclei with Newton’s equations (Verlet integration). Atoms start from a
        slightly distorted geometry with random velocities matching the chosen temperature.
      </p>
      <p>
        The total energy of nuclei + electrons — <i>Ekin + Etot</i> — must stay constant. How well it does is a direct test of the
        time step: too large a step and the integration error makes the energy drift. Symmetry is switched off
        (<code>nosym</code>): random velocities break it immediately.
      </p>
      <p>Press ▶ under the structure to play the trajectory.</p>
    </>
  ),
  questions: [
    'Run with time steps of 10, 20 and 40 a.u. How does the drift of the conserved energy change? Why is hydrogen the limiting atom?',
    'Kinetic and potential energy oscillate in antiphase. Why? What is exchanged between them?',
    'CO: estimate the vibrational frequency from the oscillation of the bond length and compare it with the vibrations lesson. What limits the accuracy of this estimate?',
    'The temperature of a single molecule fluctuates wildly. Why is "temperature" a poor concept for so few degrees of freedom?',
  ],
  async execute(ctx) {
    const [run] = await ctx.run([{ label: 'md', input: ctx.input }]);
    ctx.set({ run, dt: DTS[ctx.values.dt] });
  },
  compare: [
    { label: 'Time step', get: (d) => (d.dt ? `${d.dt} a.u.` : null) },
    { label: 'Energy drift', get: (d) => { const s = stats(d); return s ? `${fmt(s.drift, 2)} meV` : null; } },
    { label: 'Mean T', get: (d) => { const s = stats(d); return s ? `${fmt(s.meanT, 0)} K` : null; } },
  ],
  View: ({ data, system }) => {
    const s = stats(data);
    const [c1, c2, c3] = palette();
    const md = data.run?.md || [];
    const t = md.map((_, i) => (i + 1) * (data.dt || 20) * AU_FS);
    const e0 = md[0]?.econst;
    // bond length (diatomics) from the trajectory
    let freq = null, bond = null;
    if (system.id === 'CO' && data.run) {
      const geo = structuresFromRun(data.run, false).slice(1);
      bond = geo.map((g) => Math.hypot(g.atoms[0].x - g.atoms[1].x, g.atoms[0].y - g.atoms[1].y, g.atoms[0].z - g.atoms[1].z));
      freq = diatomicFrequency(t.slice(0, bond.length), bond);
    }
    return (
      <>
        <Tiles items={[
          { label: 'Conserved-energy drift', value: s ? fmt(s.drift, 2) : '—', unit: ' meV', accent: true, sub: 'max − min of Ekin + Etot' },
          { label: 'Mean temperature', value: s ? fmt(s.meanT, 0) : '—', unit: ' K' },
          { label: 'Simulated time', value: t.length ? fmt(t[t.length - 1], 1) : '—', unit: ' fs' },
          system.id === 'CO' && { label: 'Frequency from MD', value: freq ? fmt(freq, 0) : '—', unit: ' cm⁻¹', sub: system.ref.stretch ? <Ref r={system.ref.stretch} /> : null },
        ]} />
        <div class="card">
          <div class="card-head"><h3>Energies</h3><span class="hint">relative to the first step</span></div>
          <Plot
            data={[t, md.map((m) => (m.ekin - md[0].ekin) * RY_EV * 1000), md.map((m) => (m.etot - md[0].etot) * RY_EV * 1000), md.map((m) => (m.econst - e0) * RY_EV * 1000)]}
            rebuildKey={`md-${system.id}`}
            empty="Run to follow the energies along the trajectory"
            options={() => ({
              scales: { x: { time: false } },
              axes: [axis('time (fs)'), axis('ΔE (meV)', { size: 56 })],
              series: [{ label: 't' }, { label: 'kinetic', stroke: c1, width: 2, points: { show: false } },
                { label: 'potential (DFT)', stroke: c2, width: 2, points: { show: false } },
                { label: 'conserved', stroke: c3, width: 2.5, points: { show: false } }],
            })}
          />
        </div>
        {bond && (
          <div class="card">
            <div class="card-head"><h3>C–O bond length</h3><span class="hint">period between maxima → frequency</span></div>
            <Plot data={[t.slice(0, bond.length), bond]} height={180} rebuildKey="md-bond" options={() => ({
              scales: { x: { time: false } },
              axes: [axis('time (fs)'), axis('r (Å)', { size: 56 })],
              series: [{ label: 't' }, { label: 'r(C–O)', stroke: c1, width: 2, points: { size: 5, fill: c1 } }],
            })} />
          </div>
        )}
      </>
    );
  },
};

function stats(d) {
  const md = d.run?.md?.filter((m) => m.econst != null) || [];
  if (md.length < 2) return null;
  const ec = md.map((m) => m.econst);
  return { drift: (Math.max(...ec) - Math.min(...ec)) * RY_EV * 1000, meanT: md.reduce((s, m) => s + (m.temperature || 0), 0) / md.length };
}
