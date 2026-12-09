// Inside the SCF loop: one pw.x run with PWLAB_SCF_DUMP set writes, for every iteration, the input and output density,
// the potentials built from the input density, the Kohn–Sham levels and the energy terms (patch: pwlab_scf_dump in
// PW/src/electrons.f90; reader: qe/scfdump.js). The view walks through one iteration station by station.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { pwInput, aBohr, nocc } from '../systems/index.js';
import { ecutControl, slicePlane } from './l1-scf.jsx';
import { readScfDump, diffField, rms, RY_EV } from '../qe/scfdump.js';
import { sample } from '../qe/cube.js';
import { FieldSlice } from '../components/FieldSlice.jsx';
import { Plot, axis, logValues } from '../components/Plot.jsx';
import { Icon } from '../components/Icon.jsx';
import { elementOf } from '../qe/elements.js';
import { setParam } from '../qe/input.js';

const MODES = ['plain', 'TF', 'local-TF'];
const MODE_NAMES = ['Broyden', 'Broyden + TF', 'Broyden + local-TF'];

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const BOHR = 0.529177210903;            // Å
const PER_A3 = 1 / BOHR ** 3;           // e/bohr³ → e/Å³
const sci = (x, d = 1) => (x == null ? '—' : x.toExponential(d).replace('e-', '·10⁻').replace('e+', '·10').replace(/⁻0?(\d)/, (_, a) => '⁻' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[a]));
const sup = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c] ?? (c === '-' ? '⁻' : c)).join('');
const pow10 = (x) => {
  if (x == null || !(x > 0)) return '—';
  const e = Math.floor(Math.log10(x)), m = x / 10 ** e;
  return `${m.toFixed(1)}×10${sup(e)}`;
};

const STATIONS = [
  { key: 'in', label: ['ρ', 'in'], title: 'Input density' },
  { key: 'pot', label: ['V', 'eff'], title: 'Build the potential' },
  { key: 'solve', label: ['Hψ=εψ'], title: 'Solve Kohn–Sham' },
  { key: 'out', label: ['ρ', 'out'], title: 'New density' },
  { key: 'mix', label: ['mix'], title: 'Compare and mix' },
];

/** A line through the cell that crosses atoms and the space between them: bond chains, ion pairs. */
export function linePath(sys) {
  const a = aBohr(sys);
  if (sys.structure === 'rocksalt') return { from: [0, 0, 0], to: [a, 0, 0], title: 'along [100]: cation – anion – cation' };
  if (sys.structure === 'fcc') return { from: [0, 0, 0], to: [a, a, 0], title: 'along [110]: nearest neighbours' };
  return { from: [-a / 8, -a / 8, -a / 8], to: [5 * a / 8, 5 * a / 8, 5 * a / 8], title: 'along [111]: through a bond, then into the empty interstitial' };
}

const atomsOf = (sys) => sys.atoms.map(([s, x, y, z]) => ({ s, pos: [x, y, z].map((c) => c * aBohr(sys)) }));

/** Atoms within 0.2 bohr of the segment, as distances along it (Å). */
export function atomsOnLine(path, atoms, cell) {
  const d = [0, 1, 2].map((i) => path.to[i] - path.from[i]), L = Math.hypot(...d);
  const out = [];
  for (const a of atoms) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
    const p = [0, 1, 2].map((c) => a.pos[c] + i * cell[0][c] + j * cell[1][c] + k * cell[2][c] - path.from[c]);
    const t = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / L;
    if (t < -0.01 || t > L + 0.01) continue;
    const perp = Math.hypot(p[0] - (t * d[0]) / L, p[1] - (t * d[1]) / L, p[2] - (t * d[2]) / L);
    if (perp < 0.2) out.push({ x: t * BOHR, label: elementOf(a.s) });
  }
  return out;
}

/** Average over each plane of constant z (the third grid axis): [{z (Å), v}] for a slab cell, slab centred. */
function planar(field, scale = 1) {
  const [n1, n2, n3] = field.n, c = Math.hypot(...field.cell[2]) * BOHR;
  const out = new Float64Array(n3);
  for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) for (let k = 0; k < n3; k++) out[k] += field.data[(i * n2 + j) * n3 + k];
  return Array.from(out, (v, k) => ({ z: (k * c) / n3, v: (v / (n1 * n2)) * scale }));
}

/** Electrons a density change moves into the vacuum: ∫ Δρ over the planes farther than 2 Å from the outer layers. */
function vacuumCharge(field, sys) {
  const [n1, n2, n3] = field.n, c = Math.hypot(...field.cell[2]);   // bohr
  const top = ((sys.slab.layers - 1) * sys.slab.a) / 2 / BOHR, pad = 2 / BOHR;
  const dV = Math.abs(field.cell[0][0] * field.cell[1][1] - field.cell[0][1] * field.cell[1][0]) * (c / n3) / (n1 * n2);
  let q = 0;
  for (let k = 0; k < n3; k++) {
    const z = (k * c) / n3;
    if (z > top + pad && z < c - pad) for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) q += field.data[(i * n2 + j) * n3 + k] * dV;
  }
  return q;
}

/** Slab input: Al(001) layers in a tetragonal cell (ibrav = 6), a = a_fcc/√2, layer spacing a_fcc/2, vacuum along z. */
function slabInput(sys, v) {
  const { a, layers, vacuum } = sys.slab;
  const at = a / BOHR / Math.SQRT2, d = a / BOHR / 2, c = (layers - 1) * d + vacuum;
  const [[el, [mass, file]]] = Object.entries(sys.species);
  const pos = Array.from({ length: layers }, (_, i) => `  ${el}  ${(0.5 * (i % 2)).toFixed(4)}  ${(0.5 * (i % 2)).toFixed(4)}  ${((i * d) / at).toFixed(6)}`);
  return `&control
  calculation = 'scf'
/
&system
  ibrav = 6, celldm(1) = ${at.toFixed(4)}, celldm(3) = ${(c / at).toFixed(4)}
  nat = ${layers}, ntyp = 1
  ecutwfc = ${v.ecut}
  occupations = 'smearing', smearing = 'mv', degauss = ${v.degauss}
/
&electrons
  conv_thr = 1.0d-7
  mixing_beta = ${v.beta}
/
ATOMIC_SPECIES
  ${el}  ${mass}  ${file}
ATOMIC_POSITIONS (alat)
${pos.join('\n')}
K_POINTS automatic
  ${v.k} ${v.k} 1  0 0 0
`;
}

/** Profiles along z of a slab: planar averages, z shifted so that the slab sits in the middle of the plot. */
function SlabProfile({ curves, yLabel, layers, rebuildKey, note }) {
  const data = useMemo(() => {
    const n = curves[0].pts.length, c = curves[0].pts[n - 1].z * n / (n - 1);
    const mid = (layers[0] + layers[layers.length - 1]) / 2;
    const order = curves[0].pts.map((p, k) => [((p.z - mid + 1.5 * c) % c) - c / 2, k]).sort((x, y) => x[0] - y[0]);
    return [order.map(([z]) => z), ...curves.map((cv) => order.map(([, k]) => cv.pts[k].v))];
  }, [curves]);
  const mid = (layers[0] + layers[layers.length - 1]) / 2;
  return (
    <>
      <Plot data={data} height={260} rebuildKey={rebuildKey} options={() => ({
        scales: { x: { time: false }, ...(curves.some((cv) => cv.scale === 'd') ? { d: {} } : {}) },
        axes: [axis('z (Å), slab centred'), axis(yLabel, { size: 56 }),
          ...(curves.some((cv) => cv.scale === 'd') ? [axis('difference', { scale: 'd', side: 1, size: 60, grid: { show: false }, stroke: css('--pink') })] : [])],
        series: [{ label: 'z' }, ...curves.map((cv) => ({ label: cv.label, stroke: cv.color, width: cv.width || 1.8, dash: cv.dash, scale: cv.scale || 'y' }))],
        hooks: { draw: [(u) => {
          const g = u.ctx;
          g.save(); g.strokeStyle = css('--grid-strong'); g.setLineDash([3, 4]); g.lineWidth = devicePixelRatio;
          for (const z of layers) { const X = u.valToPos(z - mid, 'x', true); g.beginPath(); g.moveTo(X, u.bbox.top); g.lineTo(X, u.bbox.top + u.bbox.height); g.stroke(); }
          g.restore();
        }] },
      })} />
      <p class="card-note">{note} Dashed vertical lines: the {layers.length} atomic layers.</p>
    </>
  );
}

function prepare(dumps, run) {
  const last = dumps[dumps.length - 1];
  const its = (run?.iterations || []).filter((it) => it.cycle === 1);
  const steps = dumps.map((d, i) => {
    const dOut = diffField(d.rhoOut, d.rhoIn);
    const next = dumps[i + 1];
    return {
      d, it: its[i] || {},
      dOut,
      toFinal: diffField(d.rhoIn, last.rhoOut),
      rmsOut: rms(dOut) * PER_A3,
      rmsFinal: rms(diffField(d.rhoIn, last.rhoOut)) * PER_A3,
      step: next ? rms(diffField(next.rhoIn, d.rhoIn)) / (rms(dOut) || 1) : null,
    };
  });
  let rhoMax = 0;
  for (const d of dumps) for (const f of [d.rhoIn, d.rhoOut]) for (const v of f.data) if (v > rhoMax) rhoMax = v;
  const maxAbs = (f) => f.data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return {
    steps, last,
    rhoMax: rhoMax * PER_A3,
    diffMax: maxAbs(steps[0].dOut) * PER_A3,
    finalMax: maxAbs(steps[0].toFinal) * PER_A3,
  };
}

/* ------------------------------------------------------------------ the loop diagram */

function LoopDiagram({ station, onStation, iter, n, accuracy, converged, playing }) {
  const R = 100, C = 210, CY = 160;
  const pos = STATIONS.map((_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / STATIONS.length;
    return [C + R * Math.cos(a), CY + R * Math.sin(a)];
  });
  const arc = (i) => {
    const a0 = -Math.PI / 2 + ((i + 0.22) * 2 * Math.PI) / 5, a1 = -Math.PI / 2 + ((i + 0.78) * 2 * Math.PI) / 5;
    return `M ${C + R * Math.cos(a0)} ${CY + R * Math.sin(a0)} A ${R} ${R} 0 0 1 ${C + R * Math.cos(a1)} ${CY + R * Math.sin(a1)}`;
  };
  return (
    <svg class={'loop' + (playing ? ' playing' : '')} viewBox="0 0 420 320" role="group" aria-label="The SCF loop">
      <defs>
        <marker id="loop-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" class="loop-arrowhead" />
        </marker>
      </defs>
      <circle cx={C} cy={CY} r={R} class="loop-ring" />
      {STATIONS.map((_, i) => <path d={arc(i)} class={'loop-arc' + (i === station ? ' on' : '')} marker-end="url(#loop-arrow)" />)}
      <g class="loop-centre">
        <text x={C} y={CY - 18} class="loop-k-label">iteration</text>
        <text x={C} y={CY + 10} class="loop-k">{iter}<tspan class="loop-k-of"> / {n}</tspan></text>
        <text x={C} y={CY + 32} class={'loop-acc' + (converged ? ' done' : '')}>{converged ? 'converged' : `accuracy ${pow10(accuracy)} Ry`}</text>
      </g>
      {STATIONS.map((s, i) => (
        <g class={'loop-node' + (i === station ? ' on' : '') + (i < station ? ' past' : '')} transform={`translate(${pos[i][0]} ${pos[i][1]})`}
          onClick={() => onStation(i)} role="button" tabIndex={0} aria-label={`${i + 1}: ${s.title}`} aria-pressed={i === station}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onStation(i))}>
          <circle r="27" />
          <text y={s.label.length > 1 ? 3 : 4} class={'loop-node-label' + (s.label[0].length > 3 ? ' small' : '')}>
            {s.label[0]}{s.label[1] && <tspan dy="4" class="loop-sub">{s.label[1]}</tspan>}</text>
          {(() => {
            // station names sit outside the ring, away from the arrows
            const dx = pos[i][0] - C, dy = pos[i][1] - CY, r = Math.hypot(dx, dy);
            const tx = (dx / r) * 40, ty = (dy / r) * 40 + (dy > 10 ? 10 : dy < -10 ? -2 : 4);
            // two lines beside the ring, one above or below it
            const words = s.title.split(' '), cut = Math.ceil(words.length / 2);
            const lines = Math.abs(dx) < 10 ? [s.title] : [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
            return (
              <text x={tx} y={ty - (lines.length - 1) * 6} class="loop-node-title" style={{ textAnchor: Math.abs(dx) < 10 ? 'middle' : dx > 0 ? 'start' : 'end' }}>
                {lines.map((l, j) => <tspan x={tx} dy={j ? 12 : 0}>{l}</tspan>)}
              </text>
            );
          })()}
        </g>
      ))}
    </svg>
  );
}

/** One dot per iteration, its height the log of the SCF accuracy; click to jump. */
function Timeline({ steps, current, onPick }) {
  const acc = steps.map((s) => s.it.accuracy).filter((x) => x > 0);
  const lo = Math.log10(Math.min(...acc, 1e-10)), hi = Math.log10(Math.max(...acc, 1e-1));
  return (
    <div class="scf-timeline" role="tablist" aria-label="Iterations">
      {steps.map((s, i) => {
        const h = s.it.accuracy > 0 ? 0.15 + (0.85 * (Math.log10(s.it.accuracy) - lo)) / (hi - lo || 1) : 0.1;
        return (
          <button role="tab" aria-selected={i === current} class={'scf-tick' + (i === current ? ' on' : '')} onClick={() => onPick(i)}
            title={`iteration ${i + 1}: accuracy ${pow10(s.it.accuracy)} Ry`}>
            <span class="bar"><i style={{ height: `${Math.round(100 * h)}%` }} /></span><span>{i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ station views */

function PotentialPlot({ step, last, sys }) {
  const path = linePath(sys);
  const cell = step.d.cell;
  const atoms = atomsOnLine(path, atomsOf(sys), cell);
  const data = useMemo(() => {
    const N = 241, x = [], loc = [], vh = [], vxc = [], tot = [], fin = [];
    const L = Math.hypot(...path.to.map((t, i) => t - path.from[i]));
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), r = path.from.map((f, c) => f + t * (path.to[c] - f));
      const vl = sample(step.d.vLoc, r), h = sample(step.d.vH, r), hxc = sample(step.d.vHxc, r);
      x.push(t * L * BOHR);
      loc.push(vl * RY_EV); vh.push(h * RY_EV); vxc.push((hxc - h) * RY_EV); tot.push((vl + hxc) * RY_EV);
      fin.push((sample(last.vLoc, r) + sample(last.vHxc, r)) * RY_EV);
    }
    return [x, loc, vh, vxc, tot, fin];
  }, [step, last]);
  const [cLoc, cH, cXc, cTot] = [css('--violet'), css('--cyan'), css('--green'), css('--accent')];
  return (
    <>
      <Plot data={data} height={270} rebuildKey={'pot' + sys.id} options={() => ({
        legend: { show: true },
        scales: { x: { time: false } },
        axes: [axis('distance along the line (Å)'), axis('potential (eV)', { size: 52 })],
        series: [{ label: 'x' },
          { label: 'V_ion (local)', stroke: cLoc, width: 1.5 },
          { label: 'V_H', stroke: cH, width: 1.5 },
          { label: 'V_xc', stroke: cXc, width: 1.5 },
          { label: 'V_eff', stroke: cTot, width: 2.5 },
          { label: 'V_eff converged', stroke: cTot, width: 1, dash: [5, 4] }],
        hooks: { draw: [(u) => {
          const g = u.ctx;
          g.save();
          g.font = `600 ${11 * devicePixelRatio}px Inter Variable, system-ui, sans-serif`;
          g.textAlign = 'center';
          for (const a of atoms) {
            const X = u.valToPos(a.x, 'x', true);
            g.strokeStyle = css('--grid-strong'); g.setLineDash([3, 4]); g.lineWidth = devicePixelRatio;
            g.beginPath(); g.moveTo(X, u.bbox.top); g.lineTo(X, u.bbox.top + u.bbox.height); g.stroke();
            g.fillStyle = css('--muted'); g.fillText(a.label, X, u.bbox.top + 12 * devicePixelRatio);
          }
          g.restore();
        }] },
      })} />
      <p class="card-note">{path.title}. V_eff = V_ion + V_H + V_xc is the local potential in the Kohn–Sham equation; the nonlocal
        part of the pseudopotential (projectors) acts on ψ directly and is not drawn. Dashed: V_eff once the SCF has converged.</p>
    </>
  );
}

function LevelsView({ step, last, metal }) {
  const { d } = step;
  const nk = Math.min(d.nks, 12);
  const all = d.et.slice(0, nk).flat().concat(last.et.slice(0, nk).flat());
  const lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
  const W = 64 * nk, H = 270, y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 40);
  const ticks = [...Array(6)].map((_, i) => lo + (i * (hi - lo)) / 5);
  return (
    <svg class="levels scf-levels" viewBox={`-44 0 ${W + 76} ${H}`} preserveAspectRatio="xMidYMid meet">
      {ticks.map((v) => <g><line x1={-4} x2={W} y1={y(v)} y2={y(v)} class="lv-grid" /><text x={-8} y={y(v) + 3} class="lv-tick">{v.toFixed(0)}</text></g>)}
      {d.et.slice(0, nk).map((levels, k) => (
        <g>
          {last.et[k].map((v) => <line x1={k * 64 + 10} x2={k * 64 + 54} y1={y(v)} y2={y(v)} class="lv-final" />)}
          {levels.map((v, b) => {
            const f = d.wk[k] ? d.wg[k][b] / d.wk[k] : 0;
            return <line x1={k * 64 + 12} x2={k * 64 + 52} y1={y(v)} y2={y(v)} class="lv-now" style={{ opacity: 0.25 + 0.75 * Math.min(1, Math.max(0, f)) }}>
              <title>band {b + 1}: {v.toFixed(3)} eV, occupation {(2 * f).toFixed(2)}</title></line>;
          })}
          <text x={k * 64 + 32} y={H - 5} class="lv-k">k{k + 1}</text>
        </g>
      ))}
      {metal && <g><line x1={0} x2={W} y1={y(d.ef)} y2={y(d.ef)} class="lv-fermi" /><text x={W + 4} y={y(d.ef) + 3} class="lv-tick" style={{ textAnchor: 'start' }}>E_F</text></g>}
      <text x={-42} y={12} class="lv-tick" style={{ textAnchor: 'start' }}>eV</text>
      {d.nks > nk && <text x={W} y={12} class="lv-tick">first {nk} of {d.nks} k-points</text>}
    </svg>
  );
}

function MixPlot({ steps, current }) {
  const data = useMemo(() => {
    const x = steps.map((_, i) => i + 1);
    return [x, steps.map((s) => s.it.accuracy ?? null), steps.map((s) => s.rmsOut), x.map((_, i) => (i === current ? steps[i].it.accuracy ?? null : null))];
  }, [steps, current]);
  const [c1, c2] = [css('--accent'), css('--cyan')];
  return (
    <Plot data={data} height={220} rebuildKey={'mix' + steps.length} options={() => ({
      legend: { show: true },
      scales: { x: { time: false }, y: { distr: 3 }, r: { distr: 3 } },
      axes: [axis('iteration', { incrs: [1, 2, 5, 10] }), axis('accuracy (Ry)', { size: 62, values: logValues, stroke: c1 }),
        axis('rms ρ_out − ρ_in (e/Å³)', { scale: 'r', side: 1, size: 62, values: logValues, grid: { show: false }, stroke: c2 })],
      series: [{ label: 'iteration' },
        { label: 'estimated accuracy', stroke: c1, width: 2, points: { show: true, size: 5, fill: c1 } },
        { label: 'rms ρ_out − ρ_in', scale: 'r', stroke: c2, width: 1.5, dash: [4, 3], points: { show: true, size: 4, fill: c2 } },
        { label: 'this iteration', stroke: 'transparent', points: { show: true, size: 13, width: 2, stroke: c1, fill: 'transparent' } }],
    })} />
  );
}

/* ------------------------------------------------------------------ the view */

function ScfLoopView({ data, system, update }) {
  const prep = useMemo(() => (data.dumps?.length ? prepare(data.dumps, data.run) : null), [data.dumps, data.run]);
  const [playing, setPlaying] = useState(false);
  const [fixed, setFixed] = useState(true);
  const [logScale, setLog] = useState(null);   // null: automatic (log when the density spans more than ~2 decades)
  const n = prep?.steps.length || 0;
  const i = Math.min(data.iter ?? 0, Math.max(n - 1, 0));
  const st = data.station ?? 0;
  const go = (iter, station) => update({ iter, station });
  const next = () => (st < 4 ? go(i, st + 1) : i < n - 1 ? go(i + 1, 0) : go(0, 0));
  const prev = () => (st > 0 ? go(i, st - 1) : i > 0 ? go(i - 1, 4) : null);
  useEffect(() => {
    if (!playing || !n) return;
    const id = setTimeout(() => { if (i === n - 1 && st === 4) setPlaying(false); else next(); }, 1700);
    return () => clearTimeout(id);
  }, [playing, i, st, n]);

  if (!prep) {
    return (
      <div class="card">
        <div class="card-head"><h3>The SCF loop</h3><span class="hint">one iteration at a time</span></div>
        <div class="plot" style={{ minHeight: 160 }}><div class="plot-empty">Press Run: pw.x records what goes into every iteration, then you can step through them</div></div>
      </div>
    );
  }
  const s = prep.steps[i], d = s.d, last = prep.last;
  const converged = i === n - 1;
  const slab = !!system.slab;
  const plane = slab ? null : slicePlane(system);
  const atoms = slab ? [] : atomsOf(system);
  const diag = s.it.diag || [];
  const E = d.energies;
  const beta = data.beta;
  const sliceProps = { plane: plane?.plane, atoms, cell: d.cell, scale: PER_A3, width: 340 };
  const log = logScale ?? prep.rhoMax / ((d.nelec / d.omega) * PER_A3) > 40;
  const rhoRange = log ? [prep.rhoMax * 1e-3, prep.rhoMax] : [0, prep.rhoMax];
  const dScale = (max, cur) => (fixed ? max : cur);
  const maxAbs = (f) => f.data.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * PER_A3;

  const text = [
    <>
      <p>Iteration {i + 1} starts from an input density ρ<sub>in</sub>.{' '}
        {i === 0
          ? <>For the first one pw.x has nothing better than <b>free atoms</b>: it places each atom's valence density on its site
            (<code>startingpot = 'atomic'</code>) and rescales the sum to {d.nelec.toFixed(0)} electrons.</>
          : <>It is the <b>mixed</b> density that iteration {i} handed over.</>}</p>
      <p>{slab ? 'The plot shows' : 'The maps show'} ρ<sub>in</sub> and how far it still is from the self-consistent density,
        rms {pow10(s.rmsFinal)} e/Å³. Click a station or step through with the arrows.</p>
    </>,
    <>
      <p>Every electron feels the same local potential, built from ρ<sub>in</sub>:</p>
      <div class="eq">V<sub>eff</sub> = V<sub>ion</sub> + V<sub>H</sub>[ρ<sub>in</sub>] + V<sub>xc</sub>[ρ<sub>in</sub>]</div>
      <p><b>V<sub>H</sub></b> solves Poisson's equation, done in reciprocal space: V<sub>H</sub>(G) = 8πρ(G)/G² (Ry).
        <b> V<sub>xc</sub></b> is the LDA, point by point. V<sub>ion</sub> never changes: only the electron part is iterated.
        Hartree energy of ρ<sub>in</sub>: {(E.ehartIn * RY_EV).toFixed(2)} eV.</p>
    </>,
    <>
      <p>With V<sub>eff</sub> fixed, pw.x finds the lowest {d.nbnd} eigenstates of H at each of the {d.nks} k-points by
        iterative <b>Davidson</b> diagonalization, only as precisely as needed now.</p>
      <p>Threshold ethr = {diag.map((p) => pow10(p.ethr)).join(', then ') || '—'}, on average{' '}
        {diag.map((p) => p.avg.toFixed(1)).join(' + ') || '—'} Davidson steps per k-point.{' '}
        {s.it.lowered && <>The first threshold was too loose compared with the SCF error, so pw.x diagonalized again with a tighter one.</>}{' '}
        Bars: this iteration (faded = empty); thin grey: the converged levels.</p>
    </>,
    <>
      <p>The lowest states are filled ({system.metal ? <>smearing around E<sub>F</sub> = {d.ef.toFixed(2)} eV, since Al is a metal</> : '2 electrons per band'})
        and give a new density:</p>
      <div class="eq">ρ<sub>out</sub>(r) = Σ<sub>nk</sub> f<sub>nk</sub> |ψ<sub>nk</sub>(r)|²</div>
      <p>If ρ<sub>out</sub> equalled ρ<sub>in</sub>, the density would reproduce itself: self-consistency. Here they still differ by
        rms {pow10(s.rmsOut)} e/Å³{slab
          ? <> (pink curve). Electrons moved into the vacuum by this step: <b>{vacuumCharge(s.dOut, system).toFixed(2)}</b> of {d.nelec.toFixed(0)}.</>
          : <> (second map: red = more charge comes out than went in).</>}</p>
    </>,
    converged
      ? <><p>ρ<sub>out</sub> and ρ<sub>in</sub> now agree: the estimated accuracy {pow10(s.it.accuracy)} Ry is below <code>conv_thr</code>.
        pw.x stops, prints <code>! total energy = {data.run?.energy?.toFixed(6)} Ry</code> and computes forces and stress with this density.</p>
        <p>{n} iterations with mixing β = {beta}. Try β = 0.1 or 1.0 and run again.</p></>
      : <><p>Feeding ρ<sub>out</sub> straight back tends to overshoot: charge sloshes back and forth. pw.x <b>mixes</b> instead
        ({MODE_NAMES[data.mode ?? 0]}{data.mode ? ': the Thomas–Fermi model of screening damps long-wavelength changes, which is what sloshing is' : ''}):</p>
        <div class="eq">ρ<sub>in</sub><sup>next</sup> = ρ<sub>in</sub> + β (ρ<sub>out</sub> − ρ<sub>in</sub>) + corrections from earlier iterations</div>
        <p>Estimated accuracy {pow10(s.it.accuracy)} Ry (a norm of ρ<sub>out</sub> − ρ<sub>in</sub>), still above <code>conv_thr</code>.
          The actual step was {s.step != null ? (s.step).toFixed(2) : '—'} × (ρ<sub>out</sub> − ρ<sub>in</sub>), with β = {beta}.</p></>,
  ];

  const layerZ = slab ? Array.from({ length: system.slab.layers }, (_, k) => (k * system.slab.a) / 2) : [];
  const col = (n) => css(n);
  const slabView = slab && [
    <SlabProfile rebuildKey="slab-in" layers={layerZ} yLabel="ρ (e/Å³)" note="Density averaged over each plane parallel to the surface."
      curves={[{ label: 'ρ_in', color: col('--accent'), pts: planar(d.rhoIn, PER_A3) },
        { label: 'ρ converged', color: col('--accent'), width: 1, dash: [5, 4], pts: planar(last.rhoOut, PER_A3) },
        { label: 'ρ_in − ρ_conv', color: col('--pink'), scale: 'd', pts: planar(s.toFinal, PER_A3) }]} />,
    <SlabProfile rebuildKey="slab-pot" layers={layerZ} yLabel="potential (eV)" note="Potentials averaged over each plane. In the vacuum V_eff flattens out: its level there, above E_F, sets the work function."
      curves={[{ label: 'V_ion (local)', color: col('--violet'), pts: planar(d.vLoc, RY_EV) },
        { label: 'V_H', color: col('--cyan'), pts: planar(d.vH, RY_EV) },
        { label: 'V_xc', color: col('--green'), pts: planar(diffField(d.vHxc, d.vH), RY_EV) },
        { label: 'V_eff', color: col('--accent'), width: 2.5, pts: planar({ ...d.vLoc, data: d.vLoc.data.map((x, k) => x + d.vHxc.data[k]) }, RY_EV) }]} />,
    null,
    <SlabProfile rebuildKey="slab-out" layers={layerZ} yLabel="ρ (e/Å³)" note="Charge sloshing: in a long metallic cell ρ_out − ρ_in can move a large part of the electrons between the slab and the vacuum, and back again in the next iteration."
      curves={[{ label: 'ρ_in', color: col('--faint'), width: 1.2, pts: planar(d.rhoIn, PER_A3) },
        { label: 'ρ_out', color: col('--accent'), pts: planar(d.rhoOut, PER_A3) },
        { label: 'ρ_out − ρ_in', color: col('--pink'), scale: 'd', pts: planar(s.dOut, PER_A3) }]} />,
  ];
  const view = [
    <div class="slice-pair">
      <figure><figcaption>ρ<sub>in</sub></figcaption><FieldSlice field={d.rhoIn} range={rhoRange} log={log} unit={log ? 'e/Å³ (log)' : 'e/Å³'} {...sliceProps} fmt={(x) => x.toPrecision(2)} /></figure>
      <figure><figcaption>ρ<sub>in</sub> − ρ<sub>converged</sub></figcaption><FieldSlice field={s.toFinal} diverging range={[-1, 1].map((x) => x * dScale(prep.finalMax, maxAbs(s.toFinal)))} unit="e/Å³" {...sliceProps} /></figure>
      <p class="card-note">{plane?.title}. Red: more charge than in the converged density, blue: less.</p>
    </div>,
    <PotentialPlot step={s} last={last} sys={system} />,
    <LevelsView step={s} last={last} metal={system.metal} />,
    <div class="slice-pair">
      <figure><figcaption>ρ<sub>out</sub></figcaption><FieldSlice field={d.rhoOut} range={rhoRange} log={log} unit={log ? 'e/Å³ (log)' : 'e/Å³'} {...sliceProps} fmt={(x) => x.toPrecision(2)} /></figure>
      <figure><figcaption>ρ<sub>out</sub> − ρ<sub>in</sub></figcaption><FieldSlice field={s.dOut} diverging range={[-1, 1].map((x) => x * dScale(prep.diffMax, maxAbs(s.dOut)))} unit="e/Å³" {...sliceProps} /></figure>
      <p class="card-note">{plane?.title}. Red: the orbitals put more charge here than went in, blue: less.</p>
    </div>,
    <>
      <MixPlot steps={prep.steps} current={i} />
      <table class="compare scf-energies">
        <thead><tr><th>Energy terms at iteration {i + 1}</th><th>Ry</th><th>converged</th></tr></thead>
        <tbody>
          {[['band energy Σ f ε', E.eband, last.energies.eband],
            ['one-electron (kinetic + ionic)', E.eband + E.deband, last.energies.eband + last.energies.deband],
            ['Hartree', E.ehart, last.energies.ehart],
            ['exchange–correlation', E.etxc - E.etxcc, last.energies.etxc - last.energies.etxcc],
            ['Ewald (ion–ion)', E.ewld, last.energies.ewld],
            ...(system.metal ? [['smearing −TS', E.demet, last.energies.demet]] : []),
            ['total (pw.x, this iteration)', s.it.energy, data.run?.energy]].map(([label, v, f]) => (
            <tr><td>{label}</td><td>{v != null ? v.toFixed(5) : '—'}</td><td>{f != null ? f.toFixed(5) : '—'}</td></tr>
          ))}
        </tbody>
      </table>
    </>,
  ];

  return (
    <>
      <div class="card scf-card">
        <div class="card-head"><h3>The SCF loop</h3><span class="hint">{n} iterations · β = {beta}</span></div>
        <div class="scf-top">
          <LoopDiagram station={st} onStation={(k) => go(i, k)} iter={i + 1} n={n} accuracy={s.it.accuracy} converged={converged && st === 4} playing={playing} />
          <div class="scf-text">
            <div class="scf-station-title"><span class="scf-station-num">{st + 1}</span>{STATIONS[st].title}</div>
            <div class="prose">{text[st]}</div>
          </div>
        </div>
        <div class="scf-controls">
          <button class="ghost scf-btn" onClick={prev} disabled={i === 0 && st === 0} aria-label="Previous step"><Icon name="left" size={14} /></button>
          <button class="btn scf-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>
            <Icon name={playing ? 'pause' : 'play'} size={14} /> {playing ? 'Pause' : 'Play'}</button>
          <button class="ghost scf-btn" onClick={next} aria-label="Next step"><Icon name="right" size={14} /></button>
          <Timeline steps={prep.steps} current={i} onPick={(k) => go(k, st)} />
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>What iteration {i + 1} looks like</h3>
          <span class="hint">{st === 0 || st === 3 ? null : STATIONS[st].title}
            {(st === 0 || st === 3) && !slab && <span class="view-toggle" style={{ marginLeft: 8 }}>
              <button class={!log ? 'on' : ''} onClick={() => setLog(false)} title="Density on a linear colour scale">linear</button>
              <button class={log ? 'on' : ''} onClick={() => setLog(true)} title="Density on a logarithmic colour scale (3 decades)">log</button></span>}
            {(st === 0 || st === 3) && !slab && <span class="view-toggle" style={{ marginLeft: 6 }}>
              <button class={fixed ? 'on' : ''} onClick={() => setFixed(true)} title="Same colour scale for every iteration">fixed scale</button>
              <button class={!fixed ? 'on' : ''} onClick={() => setFixed(false)} title="Rescale to this iteration's largest difference">rescale</button></span>}
          </span></div>
        {(slabView && slabView[st]) || view[st]}
      </div>
    </>
  );
}

export default {
  id: 'scfloop',
  title: 'Inside the SCF loop',
  short: 'One iteration, step by step',
  level: 'Under the hood',
  systems: ['Si', 'Al', 'MgO', 'Al001'],
  controls: (sys) => [
    { id: 'beta', label: 'Mixing β', min: 0.1, max: 1.0, step: 0.1, value: sys.slab ? 0.7 : 0.3 },
    { id: 'mode', label: 'Mixing scheme', type: 'select', options: MODE_NAMES, value: 0 },
    ...(sys.metal ? [{ id: 'degauss', label: 'Smearing width', min: 0.005, max: 0.05, step: 0.005, value: 0.02, unit: 'Ry', fmt: (x) => `${x.toFixed(3)} Ry` }] : []),
    sys.slab
      ? { id: 'k', label: 'k-point grid', min: 2, max: 8, step: 1, value: 4, fmt: (v) => `${v}×${v}×1` }
      : { id: 'k', label: 'k-point grid', min: 2, max: sys.metal ? 10 : 6, step: 1, value: sys.metal ? 6 : 3, fmt: (v) => `${v}×${v}×${v}` },
    sys.slab ? { id: 'ecut', label: 'Plane-wave cutoff', min: 14, max: 25, step: 1, value: 16, unit: 'Ry' } : ecutControl(sys),
  ],
  // insulators get empty bands too, so the gap shows in the levels
  template: (v, sys) => {
    const t = sys.slab ? slabInput(sys, v)
      : pwInput(sys, { ecut: v.ecut, k: v.k, beta: v.beta, degauss: v.degauss, nbnd: sys.metal ? undefined : nocc(sys) + 4, stress: false, forces: false });
    return v.mode ? setParam(t, 'electrons', 'mixing_mode', `'${MODES[v.mode]}'`) : t;
  },
  Guide: () => (
    <>
      <p>
        The <b>self-consistent field</b> (SCF) cycle is the heart of every DFT code. The Kohn–Sham potential depends on the
        density, and the density on the orbitals that the potential produces. <code>pw.x</code> goes round the same loop until
        the two agree:
      </p>
      <div class="eq">ρ<sub>in</sub> → V<sub>eff</sub>[ρ<sub>in</sub>] → H ψ = ε ψ → ρ<sub>out</sub> → mix → ρ<sub>in</sub></div>
      <p>
        Press <b>Run</b>. This copy of <code>pw.x</code> carries a small addition that saves, at every iteration, the input and
        output density, the potentials and the Kohn–Sham levels, the real numbers of that iteration, not a cartoon. Then step
        through the five stations with ▶, or press <b>Play</b>.
      </p>
      <p>
        Watch three things: how quickly the bonding charge appears (Si), how the potential deepens or flattens as the density
        moves, and how the mixing parameter β trades speed against stability. MgO, with charge moving between ions, is
        a hard case for an insulator; Al shows the Fermi level moving as states are refilled.
      </p>
      <p>
        The <b>Al(001) slab</b> is where mixing really matters. In a long metallic cell a small change of the density shifts the
        potential over long distances, and the orbitals answer with a large, opposite change: charge pours out of the slab into
        the vacuum and back. This is <b>charge sloshing</b>. Run it with plain Broyden mixing and watch the accuracy jump up by
        orders of magnitude in iteration 2, then switch the scheme to <b>local-TF</b>, which damps those long-wavelength swings
        with a Thomas–Fermi model of screening.
      </p>
    </>
  ),
  questions: [
    'Si: which station changes most between iteration 1 and 2? Where does charge move, and why are free atoms a poor guess for a covalent crystal?',
    'Set β = 1.0 and run MgO. Does the accuracy fall steadily? What does the ρ_out − ρ_in map do from one iteration to the next?',
    'Set β = 0.1. How many iterations now? Compare the actual step reported at "Compare and mix" with β: what do the Broyden corrections add?',
    'In the potential plot, V_H and V_xc partly cancel. Which one dominates between the atoms, and which near them?',
    'Early iterations use a loose Davidson threshold (ethr). Why is it wasteful to diagonalize exactly while the potential is still wrong?',
    'Al: follow E_F through the iterations. Why do metals usually need smearing and more careful mixing than insulators?',
    'Al(001) slab, β = 0.7: compare Broyden with Broyden + local-TF. In which iteration does the plain scheme go wrong, and what does ρ_out − ρ_in look like there?',
    'Halve the smearing width for the slab. Does the SCF need more iterations? Why does a sharper Fermi surface make mixing harder?',
  ],
  async execute(ctx) {
    const [run] = await ctx.run([{ label: 'scf', input: ctx.input, env: { PWLAB_SCF_DUMP: '1' }, keep: 'pwlab-scf-' }]);
    const files = Object.entries(run.binary || {}).sort((a, b) => parseInt(a[0].match(/\d+/)) - parseInt(b[0].match(/\d+/)));
    if (!files.length) throw new Error('pw.x wrote no per-iteration data: this build of pw.x lacks the Plane-Wave Lab SCF patch');
    const dumps = files.map(([, bytes]) => readScfDump(bytes));
    ctx.set({ run, dumps, beta: ctx.values.beta, mode: ctx.values.mode, iter: 0, station: 0 });
  },
  compare: [
    { label: 'Mixing β', get: (d) => d.beta },
    { label: 'Scheme', get: (d) => MODE_NAMES[d.mode ?? 0] },
    { label: 'Iterations', get: (d) => d.dumps?.length },
    { label: 'Total energy (Ry)', get: (d) => d.run?.energy?.toFixed(6) },
  ],
  View: ScfLoopView,
};
