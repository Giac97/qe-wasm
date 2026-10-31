import { Plot, axis } from '../components/Plot.jsx';
import { crystalDeck } from './decks.js';
import { setParam, setCard } from '../qe/input.js';
import { pathFor, samplePath } from '../qe/analysis.js';
import { Tiles, fmt, Ref } from './common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const HBAR_EVS = 6.582119569e-16;   // eV·s (CODATA 2018)
const NEAR_K = [0.02, 0.04, 0.06];  // extra points just past K towards Γ, as fractions of |KΓ|

/** The two pw.x steps: scf (the lesson input) → bands along Γ–M–K–Γ. */
function plan(values, sys, input) {
  const path = hexPath(values.vacuum / sys.lattice.a, 12);
  const kcard = `K_POINTS tpiba\n  ${path.kpts.length}\n` + path.kpts.map((k) => '  ' + k.map((c) => c.toFixed(6)).join('  ') + '  1').join('\n');
  const bands = setCard(setParam(setParam(setParam(input, 'control', 'calculation', 'bands'), 'control', 'verbosity', 'high'), 'system', 'nbnd', 8), 'K_POINTS', kcard);
  return { path, steps: [{ label: 'scf', input }, { label: 'bands', input: bands }] };
}

/** Γ–M–K–Γ path with a few extra points next to K (for the slope of the Dirac cone). */
function hexPath(ca, density) {
  const p = samplePath(pathFor(4, ca).slice(0, 4), density);   // Γ–M–K–Γ (Γ→A is out of plane)
  const iK = p.ticks.findIndex((t) => t.label === 'K');
  const xK = p.ticks[iK].x, xG = p.ticks[iK + 1].x;
  const kK = p.kpts[p.x.findIndex((x) => Math.abs(x - xK) < 1e-9)];
  const at = p.x.findIndex((x) => Math.abs(x - xK) < 1e-9) + 1;
  const extra = NEAR_K.map((f) => ({ k: kK.map((c) => c * (1 - f)), x: xK + f * (xG - xK) }));
  return {
    ...p,
    kpts: [...p.kpts.slice(0, at), ...extra.map((e) => e.k), ...p.kpts.slice(at)],
    x: [...p.x.slice(0, at), ...extra.map((e) => e.x), ...p.x.slice(at)],
    iK: at - 1, nearK: extra.length,
  };
}

export default {
  id: 'twod',
  title: '2D materials',
  short: 'Graphene’s Dirac cone, h-BN’s gap',
  level: 'Materials',
  systems: ['graphene', 'hBN'],
  view3d: 'bz',
  controls: [
    { id: 'vacuum', label: 'Interlayer distance (vacuum)', min: 8, max: 20, step: 2, value: 12, unit: 'Å' },
    { id: 'k', label: 'k-point grid', min: 6, max: 15, step: 3, value: 9, fmt: (v) => `${v}×${v}×1` },
  ],
  template: (v, sys) => crystalDeck(sys, {
    ecut: 25, ecutrho: 200, k: v.k, vacuum: v.vacuum,
    system: sys.id === 'graphene' ? ["occupations = 'smearing', smearing = 'mv', degauss = 0.01"] : [],
  }),
  Guide: () => (
    <>
      <p>
        A plane-wave code needs three-dimensional periodicity, so a single layer is modelled as a stack of layers separated by
        <b> vacuum</b>; it must be thick enough that the layers do not talk to each other. The Brillouin zone becomes a flat hexagon,
        and only one k-point is needed perpendicular to the layer.
      </p>
      <p>
        In <b>graphene</b> the two carbon sublattices are equivalent, and the π and π* bands touch exactly at K: near that point the
        energy grows <i>linearly</i> with the distance from K, E = ± ħ v<sub>F</sub> |k − K|, like massless relativistic particles.
        In <b>h-BN</b> boron and nitrogen sit on the two sublattices; that difference opens a gap.
      </p>
    </>
  ),
  questions: [
    'Graphene: is there a gap at K? Is the dispersion near K linear? Compare your Fermi velocity with the measured value.',
    'h-BN has the same lattice. What breaks the degeneracy at K, and why does that open a gap?',
    'LDA underestimates the h-BN gap. By how much, roughly? Is that the same "band-gap problem" seen in lesson 5?',
    'Change the vacuum from 8 to 20 Å: does the band structure change? Why does the total energy hardly depend on it beyond ~10 Å?',
  ],
  steps: (values, sys, input) => plan(values, sys, input).steps,
  async execute(ctx) {
    const sys = ctx.system;
    const p = plan(ctx.values, sys, ctx.input);
    ctx.progress(0, 2, 'SCF, then bands Γ–M–K–Γ');
    const [scf, bnd] = await ctx.run(p.steps.map((st, k) => (k ? { ...st, input: ctx.stepInput(st.label, st.input) } : st)));
    if (bnd.bands.k.length !== p.path.kpts.length) throw new Error('The band step uses other k-points than planned: this lesson needs the Γ–M–K–Γ path (press Reset).');
    ctx.set({ path: p.path, bands: bnd.bands, fermi: scf.fermi, homo: scf.homo, metal: sys.id === 'graphene', a: sys.lattice.a, energy: scf.energy });
  },
  compare: [
    { label: 'Gap at K (eV)', get: (d) => (d.bands ? fmt(analyse(d).gapK, 2) : null) },
    { label: 'v_F (10⁶ m/s)', get: (d) => (d.bands && d.metal ? fmt(analyse(d).vF / 1e6, 2) : null) },
  ],
  View: ({ data, system }) => {
    if (!data.bands?.e.length) return <div class="card"><div class="card-head"><h3>Bands</h3></div><Plot data={[[]]} empty="Run to compute the bands" /></div>;
    const r = analyse(data);
    const e = data.bands.e, nb = Math.min(...e.map((x) => x.length));
    const table = [data.path.x.slice(0, e.length), ...[...Array(nb)].map((_, b) => e.map((x) => x[b] - r.zero))];
    const accent = css('--accent'), cyan = css('--cyan');
    return (
      <>
        <Tiles items={[
          { label: 'Gap at K', value: fmt(r.gapK, 3), unit: ' eV', accent: true, sub: system.ref.gap ? <Ref r={system.ref.gap} /> : null },
          data.metal && { label: 'Fermi velocity', value: fmt(r.vF / 1e6, 2), unit: ' × 10⁶ m/s', accent: true, sub: <Ref r={system.ref.vF} /> },
          !data.metal && { label: 'Smallest gap', value: fmt(r.minGap, 3), unit: ' eV' },
          { label: 'Total energy', value: fmt(data.energy, 5), unit: ' Ry', sub: 'compare across vacuum sizes' },
        ]} />
        <div class="card">
          <div class="card-head"><h3>π bands of the honeycomb layer</h3><span class="hint">{data.metal ? 'relative to E_F' : 'relative to the valence-band maximum'}</span></div>
          <Plot data={table} height={340} rebuildKey={`2d-${system.id}-${e.length}`} options={() => ({
            legend: { show: false }, cursor: { y: false },
            scales: { x: { time: false, range: [0, data.path.x[data.path.x.length - 1]] } },
            axes: [axis('', { splits: () => data.path.ticks.map((t) => t.x), values: () => data.path.ticks.map((t) => t.label), grid: { stroke: css('--grid-strong'), width: 1 } }),
              axis(data.metal ? 'E − E_F (eV)' : 'E − E_VBM (eV)', { size: 56 })],
            series: [{}, ...[...Array(nb)].map((_, b) => ({ label: `band ${b + 1}`, stroke: b < 4 ? accent : cyan, width: 2, points: { show: false } }))],
          })} />
        </div>
      </>
    );
  },
};

/** Gap at K, smallest gap, Fermi velocity from the slope of bands 4 and 5 next to K. */
function analyse(d) {
  const e = d.bands.e, iK = d.path.iK;
  const vbm = Math.max(...e.map((x) => x[3]));
  const zero = d.metal ? d.fermi : vbm;
  const gapK = e[iK][4] - e[iK][3];
  const minGap = Math.min(...e.map((x) => x[4])) - vbm;
  // |k − K| in Å⁻¹ for the extra points: path x is in 2π/a
  const scale = (2 * Math.PI) / d.a;
  const slopes = [];
  for (let j = 1; j <= d.path.nearK; j++) {
    const dk = (d.path.x[iK + j] - d.path.x[iK]) * scale;
    slopes.push(Math.abs(e[iK + j][4] - e[iK][4]) / dk, Math.abs(e[iK + j][3] - e[iK][3]) / dk);
  }
  const slope = slopes.reduce((a, b) => a + b, 0) / slopes.length;   // eV·Å
  return { zero, gapK, minGap, vF: (slope * 1e-10) / HBAR_EVS };
}
