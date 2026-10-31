import { Plot, axis, palette } from '../components/Plot.jsx';
import { crystalDeck, moleculeDeck } from './decks.js';
import { readOutputXml } from '../qe/xml.js';
import { gaussianDos } from '../qe/dos.js';
import { RY_EV } from '../qe/parse.js';
import { Tiles, fmt, Ref } from './common.jsx';

const SCANS = { Fe: [0, 0.5, 1, 1.5, 2, 2.5, 3], Ni: [0, 0.2, 0.4, 0.6, 0.8, 1.0] };
const SMEAR = (w) => `occupations = 'smearing', smearing = 'mv', degauss = ${w}`;

export default {
  id: 'magnetism',
  title: 'Magnetism',
  short: 'Spin polarisation, Stoner, triplet oxygen',
  level: 'Magnetism',
  systems: ['Fe', 'Ni', 'O2'],
  controls: (sys) => (sys.molecule ? [] : [
    { id: 'k', label: 'k-point grid', min: 4, max: 12, step: 1, value: 8, fmt: (v) => `${v}×${v}×${v}` },
    { id: 'scan', label: 'Energy vs. moment', type: 'select', options: ['skip', 'scan E(M)'], value: 1 },
  ]),
  // the editor shows the spin-polarised (ferromagnetic) calculation
  template: (v, sys) => sys.molecule
    ? moleculeDeck(sys, sys.starts.equilibrium, { ecut: 30, system: ["occupations = 'smearing', smearing = 'gaussian', degauss = 0.005", 'nspin = 2', 'tot_magnetization = 2'] })
    : crystalDeck(sys, { ecut: 30, ecutrho: 240, k: v.k, system: [SMEAR(0.02), 'nspin = 2', 'starting_magnetization(1) = 0.5'], electrons: ['mixing_beta = 0.3'] }),
  Guide: () => (
    <>
      <p>
        With <code>nspin = 2</code>, <code>pw.x</code> solves separate Kohn–Sham equations for spin-up and spin-down electrons. If
        it pays to put more electrons in one spin channel, the self-consistent solution is <b>magnetic</b>: the exchange-correlation
        energy gained outweighs the kinetic energy spent promoting electrons above the Fermi level.
      </p>
      <p>
        That competition is the <b>Stoner picture</b>: magnetism wins when the density of states at the Fermi level is high — as in the
        narrow 3d bands of Fe and Ni. For the metals, <b>Run</b> compares a non-magnetic and a ferromagnetic calculation and then
        fixes the moment (<code>tot_magnetization</code>) at several values to map E(M); the spin-resolved DOS shows the exchange
        splitting directly.
      </p>
      <p>
        For O₂, the question is molecular: the spin triplet (two parallel unpaired electrons in the π* orbitals) against a
        spin-restricted singlet.
      </p>
    </>
  ),
  questions: [
    'Fe: where is the minimum of E(M)? Compare it with the moment of the free ferromagnetic calculation.',
    'Why is the moment of Ni so much smaller than that of Fe? Look at how full the d band is in the DOS.',
    'In the spin-resolved DOS, how large is the exchange splitting between the up and down d bands? Relate it to the moment.',
    'O₂: the triplet is lower than the singlet. Compare the energy difference with the measured singlet excitation — but note: the spin-restricted DFT singlet is not exactly the a¹Δg state. Why not?',
  ],
  async execute(ctx) {
    const sys = ctx.system;
    if (sys.molecule) {
      const at = sys.starts.equilibrium;
      ctx.progress(0, 2, 'singlet and triplet');
      const [singlet] = await ctx.run([{ label: 'singlet (nspin = 1)', input: moleculeDeck(sys, at, { ecut: 30, system: ["occupations = 'smearing', smearing = 'gaussian', degauss = 0.01"] }) }]);
      ctx.progress(1, 2, 'triplet');
      const [triplet] = await ctx.run([{ label: 'triplet (tot_magnetization = 2)', input: ctx.input }]);
      ctx.set({ molecule: true, singlet: singlet.energy, triplet: triplet.energy, moment: triplet.magnetization });
      return;
    }
    const { k, scan } = ctx.values;
    const moments = scan ? SCANS[sys.id] : [];
    const n = 2 + moments.length;
    ctx.progress(0, n, 'non-magnetic');
    const [nm] = await ctx.run([{ label: 'non-magnetic', input: crystalDeck(sys, { ecut: 30, ecutrho: 240, k, system: [SMEAR(0.02)] }) }]);
    ctx.set({ nm: nm.energy });
    ctx.progress(1, n, 'ferromagnetic');
    const [fm] = await ctx.run([{ label: 'ferromagnetic', input: ctx.input }]);
    const x = readOutputXml(fm.xml);
    ctx.set({ fm: fm.energy, moment: fm.magnetization, absMoment: fm.absMagnetization, dos: { up: x.up, down: x.down, weights: x.weights, fermi: x.fermi } });
    const curve = [];
    for (let i = 0; i < moments.length; i++) {
      const M = moments[i];
      ctx.progress(2 + i, n, `M = ${M} μB`);
      const [r] = await ctx.run([{ label: `M = ${M}`, input: crystalDeck(sys, { ecut: 30, ecutrho: 240, k, system: [SMEAR(0.02), 'nspin = 2', `tot_magnetization = ${M}`], electrons: ['mixing_beta = 0.3'] }) }]);
      curve.push({ M, E: r.energy });
      ctx.set({ curve: [...curve] });
    }
  },
  compare: [
    { label: 'Moment (μB)', get: (d) => (d.moment != null ? fmt(d.moment, 2) : null) },
    { label: 'E(magnetic) − E(non-magnetic)', get: (d) => (d.molecule ? (d.singlet != null ? `${fmt((d.triplet - d.singlet) * RY_EV, 2)} eV` : null) : d.fm != null ? `${fmt((d.fm - d.nm) * RY_EV * 1000, 0)} meV` : null) },
  ],
  View: ({ data, system }) => (system.molecule ? <O2View data={data} system={system} /> : <MetalView data={data} />),
};

function O2View({ data, system }) {
  const dE = data.singlet != null && data.triplet != null ? (data.singlet - data.triplet) * RY_EV : null;
  return (
    <Tiles items={[
      { label: 'E(singlet) − E(triplet)', value: dE != null ? fmt(dE, 3) : '—', unit: ' eV', accent: true, sub: <Ref r={system.ref.singletTriplet} /> },
      { label: 'Triplet moment', value: data.moment != null ? fmt(data.moment, 2) : '—', unit: ' μB', sub: 'two unpaired electrons' },
    ]} />
  );
}

function MetalView({ data }) {
  const [c1, c2] = palette();
  const curve = data.curve || [];
  const emin = curve.length ? Math.min(...curve.map((p) => p.E)) : 0;
  const dE = data.fm != null && data.nm != null ? (data.fm - data.nm) * RY_EV * 1000 : null;
  let dos = [[]];
  if (data.dos?.up) {
    const w = 0.25, d = data.dos;
    const lo = Math.min(...d.up.map((e) => e[0]), ...d.down.map((e) => e[0])) - 1;
    const hi = d.fermi + 6;
    const up = gaussianDos(d.up, d.weights, { width: w, emin: lo, emax: hi, de: 0.02, spinFactor: 1 });
    const dn = gaussianDos(d.down, d.weights, { width: w, emin: lo, emax: hi, de: 0.02, spinFactor: 1 });
    dos = [up.e.map((E) => E - d.fermi), up.dos, dn.dos.map((x) => -x)];
  }
  return (
    <>
      <Tiles items={[
        { label: 'Magnetic moment', value: data.moment != null ? fmt(data.moment, 2) : '—', unit: ' μB/atom', accent: true, sub: data.absMoment != null ? `absolute ${fmt(data.absMoment, 2)} μB` : null },
        { label: 'E(FM) − E(non-magnetic)', value: dE != null ? fmt(dE, 0) : '—', unit: ' meV/atom', accent: true, sub: dE != null && dE < 0 ? 'ferromagnet is more stable' : null },
      ]} />
      <div class="card">
        <div class="card-head"><h3>Energy vs. magnetic moment</h3><span class="hint">tot_magnetization fixed · relative to the minimum</span></div>
        <Plot
          data={[curve.map((p) => p.M), curve.map((p) => (p.E - emin) * RY_EV * 1000)]}
          rebuildKey="mag-curve"
          empty="Choose “scan E(M)” and run"
          options={() => ({
            scales: { x: { time: false } },
            axes: [axis('M (μB per atom)'), axis('E − E_min (meV)', { size: 56 })],
            series: [{ label: 'M' }, { label: 'E(M)', stroke: c1, width: 2, points: { size: 8, fill: c1 } }],
          })}
        />
      </div>
      <div class="card">
        <div class="card-head"><h3>Spin-resolved density of states</h3><span class="hint">ferromagnetic run · up above, down below · 0 = E_F</span></div>
        <Plot
          data={dos}
          rebuildKey="mag-dos"
          height={220}
          empty="The spin-resolved DOS appears after the run"
          options={() => ({
            legend: { show: true },
            scales: { x: { time: false } },
            axes: [axis('E − E_F (eV)'), axis('DOS (states/eV)', { size: 56 })],
            series: [{ label: 'E' },
              { label: 'spin up', stroke: c1, fill: c1 + '33', width: 1.5, points: { show: false } },
              { label: 'spin down', stroke: c2, fill: c2 + '33', width: 1.5, points: { show: false } }],
          })}
        />
      </div>
    </>
  );
}
