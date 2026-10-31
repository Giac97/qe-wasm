// Views of a generated pseudopotential, shared by the "Build a pseudopotential" lesson and the generator tool:
// plane-wave content of the orbitals (why r_c sets the cutoff), potentials and projectors, charges, atomic levels.
import { useMemo } from 'preact/hooks';
import { Plot, axis, palette, logValues } from './Plot.jsx';
import { readUpf } from '../qe/upf.js';
import { readTable } from '../qe/ld1.js';
import { missingNorm, cutoffFor } from '../qe/radial.js';
import { Tiles, fmt } from '../lessons/common.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const colors = () => [...palette(), css('--gold')];
const L = { S: 0, P: 1, D: 2, F: 3 };
const TOL = 1e-3;   // "converged" = less than 0.1 % of the orbital's norm above the cutoff

/** Vertical marker lines (x values) drawn under a uPlot chart. */
const marks = (xs, color) => (u) => {
  const g = u.ctx;
  g.save();
  g.setLineDash([5, 4]);
  g.strokeStyle = color;
  for (const x of xs.filter((v) => v != null && Number.isFinite(v))) {
    const px = u.valToPos(x, 'x', true);
    if (px < u.bbox.left || px > u.bbox.left + u.bbox.width) continue;
    g.beginPath(); g.moveTo(px, u.bbox.top); g.lineTo(px, u.bbox.top + u.bbox.height); g.stroke();
  }
  g.restore();
};

/**
 * upf: the UPF text; ps: readPsWfc() of `<prefix>ps.wfc` (valence AE and PS orbitals); aeWfc: text of `<prefix>.wfc`
 * (all AE orbitals); levels: readLevels(); ecut: cutoff to mark (Ry) with its label.
 */
export function PseudoViews({ upf, ps, aeWfc, levels = [], ecut = null, ecutLabel = 'cutoff', zed }) {
  const c = colors();
  const u = useMemo(() => { try { return upf ? readUpf(upf) : null; } catch { return null; } }, [upf]);
  const valence = ps ? Object.keys(ps.ps) : [];

  // plane-wave content: missing norm above E for every valence orbital, AE and PS
  const pw = useMemo(() => {
    if (!ps) return null;
    const emax = Math.max(200, 3 * (ecut || 0));
    return valence.map((k) => {
      const l = L[k.slice(-1)];
      const psN = missingNorm(ps.r, ps.ps[k], l, { emax, n: 400 }), aeN = ps.ae[k] ? missingNorm(ps.r, ps.ae[k], l, { emax, n: 400 }) : null;
      // the all-electron orbitals need far more than the plotted range: their tile value comes from a wider scan
      const aeWide = ps.ae[k] ? missingNorm(ps.r, ps.ae[k], l, { emax: 2000, n: 600 }) : null;
      return { k, psN, aeN, ps: cutoffFor(psN, TOL), ae: aeWide ? cutoffFor(aeWide, TOL) : null };
    });
  }, [ps, ecut]);

  // charges (4πr²ρ): AE core and valence from the AE orbitals and occupations; PS valence and partial core from the UPF
  const ch = useMemo(() => {
    if (!aeWfc || !u) return null;
    const t = readTable(aeWfc);
    const occ = Object.fromEntries(levels.map((x) => [x.label, x.occ]));
    const r = t.rows.map((x) => x[0]);
    // columns of <prefix>.wfc are r·R(r), so Σ occ·(rR)² = 4πr²ρ
    const sum = (labels) => r.map((_, i) => labels.reduce((s, lab) => s + (occ[lab] || 0) * t.rows[i][t.cols.indexOf(lab)] ** 2, 0));
    const labs = t.cols.slice(1);
    return { r, core: sum(labs.filter((x) => !valence.includes(x))), val: sum(labs.filter((x) => valence.includes(x))) };
  }, [aeWfc, u, levels]);

  if (!u || !ps) return null;
  const rcs = [...new Set(u.betas.map((b) => b.rc))];
  const rmax = 1.8 * Math.max(...u.betas.map((b) => b.rcus), 1.5);

  // ---- plane-wave content
  const pwTable = [pw[0].psN.E, ...pw.flatMap((o) => [o.aeN ? o.aeN.missing : o.psN.E.map(() => null), o.psN.missing])];
  const pwSeries = [{ label: 'E (Ry)' }, ...pw.flatMap((o, j) => [
    { label: `AE ${o.k}`, stroke: c[j % c.length], width: 2, points: { show: false } },
    { label: `PS ${o.k}`, stroke: c[j % c.length], width: 2, dash: [6, 4], points: { show: false } },
  ])];

  // ---- potentials (Ry), clipped so that −2Z/r stays readable
  const onMesh = (vals) => u.r.map((x, i) => (x <= rmax ? i : -1)).filter((i) => i >= 0).map((i) => vals[i]);
  const rr = onMesh(u.r);
  const floor = -8 * u.zval;
  const clip = (v) => (v < floor ? null : v);
  const potTable = [rr, onMesh(u.local).map(clip), rr.map((x) => clip(-2 * u.zval / x)), zed ? rr.map((x) => clip(-2 * zed / x)) : rr.map(() => null)];
  const betaTable = [rr, ...u.betas.map((b) => onMesh(b.values))];

  // ---- charges
  let chTable = [[]], chSeries = [];
  if (ch) {
    const keep = ch.r.map((x, i) => (x <= rmax ? i : -1)).filter((i) => i >= 0);
    const at = (arr) => keep.map((i) => arr[i]);
    // UPF quantities on the AE grid (same logarithmic mesh for ld1.x output; interpolate otherwise)
    const interp = (vals) => keep.map((i) => {
      const x = ch.r[i];
      let j = u.r.findIndex((y) => y >= x);
      if (j <= 0) return vals[0];
      const t = (x - u.r[j - 1]) / (u.r[j] - u.r[j - 1]);
      return vals[j - 1] * (1 - t) + vals[j] * t;
    });
    chTable = [at(ch.r), at(ch.val), interp(u.rhoatom)];
    chSeries = [{ label: 'r' }, { label: 'AE valence', stroke: c[0], width: 2, points: { show: false } },
      { label: 'PS valence', stroke: c[0], width: 2, dash: [6, 4], points: { show: false } }];
    chTable.push(at(ch.core));
    chSeries.push({ label: 'AE core', stroke: css('--muted'), width: 1.5, points: { show: false } });
    if (u.nlcc) {
      chTable.push(interp(u.nlcc.map((v, i) => 4 * Math.PI * u.r[i] ** 2 * v)));
      chSeries.push({ label: 'partial core (NLCC)', stroke: c[1], width: 2, dash: [3, 3], points: { show: false } });
    }
  }

  return (
    <>
      <Tiles items={pw.map((o) => ({
        label: `${o.k}: 99.9 % of the norm below`, value: o.ps != null ? fmt(o.ps, 0) : '> ' + fmt(o.psN.E.at(-1), 0), unit: ' Ry',
        sub: o.aeN ? `all-electron ${o.k}: ${o.ae != null ? fmt(o.ae, 0) + ' Ry' : 'more than 2000 Ry'}` : '',
      }))} />
      <div class="card">
        <div class="card-head"><h3>Plane-wave content of the orbitals</h3><span class="hint">solid: all-electron · dashed: pseudo</span></div>
        <Plot data={pwTable} rebuildKey={`pv-pw-${valence.join()}-${ecut}`} options={() => ({
          scales: { x: { time: false }, y: { distr: 3, range: [1e-5, 1] } },
          axes: [axis('plane-wave kinetic energy E (Ry)'), axis('norm above E', { size: 60, values: logValues })],
          series: pwSeries,
          hooks: { drawClear: [marks([ecut], css('--violet'))] },
        })} />
        <p class="card-note">Share of each orbital's norm carried by plane waves above kinetic energy E (a plane wave e<sup>iq·r</sup> has E = q² Ry).
          {ecut != null && <> Violet line: {ecutLabel}, {fmt(ecut, 0)} Ry.</>} A basis cut at E<sub>cut</sub> can only describe the part of an orbital
          below that energy. The all-electron orbitals oscillate near the nucleus and keep weight up to hundreds of Ry; inside r<sub>c</sub> the
          pseudo-orbitals are smooth, so their weight dies off early. A larger r<sub>c</sub> moves the dashed curves left.</p>
      </div>
      <div class="row">
        <div class="card">
          <div class="card-head"><h3>Local potential</h3><span class="hint">Ry · dashed lines: r_c</span></div>
          <Plot data={potTable} height={220} rebuildKey={`pv-pot-${u.element}-${rmax}`} options={() => ({
            scales: { x: { time: false } },
            axes: [axis('r (bohr)'), axis('V(r) (Ry)', { size: 56 })],
            series: [{ label: 'r' }, { label: 'V_loc (pseudo)', stroke: c[0], width: 2, points: { show: false } },
              { label: `−2Z_val/r (Z_val = ${u.zval})`, stroke: css('--muted'), width: 1.5, dash: [5, 4], points: { show: false } },
              { label: zed ? `−2Z/r (nucleus, Z = ${zed})` : '−2Z/r', stroke: c[1], width: 1.5, points: { show: false } }],
            hooks: { drawClear: [marks(rcs, css('--muted'))] },
          })} />
        </div>
        <div class="card">
          <div class="card-head"><h3>Projectors r·β(r)</h3><span class="hint">nonlocal part · zero beyond r_c</span></div>
          <Plot data={betaTable} height={220} rebuildKey={`pv-beta-${u.element}-${u.betas.length}`} options={() => ({
            scales: { x: { time: false } },
            axes: [axis('r (bohr)'), axis('r·β(r)', { size: 56 })],
            series: [{ label: 'r' }, ...u.betas.map((b, j) => ({ label: `β ${b.label} (l=${b.l})`, stroke: c[j % c.length], width: 2, points: { show: false } }))],
            hooks: { drawClear: [marks(rcs, css('--muted'))] },
          })} />
        </div>
      </div>
      {ch && (
        <div class="row">
          <div class="card">
            <div class="card-head"><h3>Charges 4πr²ρ(r)</h3><span class="hint">AE solid · pseudo dashed</span></div>
            <Plot data={chTable} height={220} rebuildKey={`pv-ch-${u.element}-${chSeries.length}`} options={() => ({
              scales: { x: { time: false } },
              axes: [axis('r (bohr)'), axis('4πr²ρ (e/bohr)', { size: 56 })],
              series: chSeries,
              hooks: { drawClear: [marks(rcs, css('--muted'))] },
            })} />
          </div>
          {levels.length > 0 && <Levels levels={levels} valence={valence} />}
        </div>
      )}
    </>
  );
}

/** All-electron levels on a logarithmic energy axis; core states (replaced by the pseudopotential) greyed out. */
function Levels({ levels, valence }) {
  const H = 220, W = 260, pad = { t: 14, b: 24, l: 48, r: 70 };
  const es = levels.map((x) => -x.e).filter((e) => e > 0);
  const lo = Math.log10(Math.min(...es) / 2), hi = Math.log10(Math.max(...es) * 1.5);
  const Y = (e) => pad.t + ((Math.log10(Math.max(-e, 1e-3)) - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const decades = [];
  for (let d = Math.ceil(lo); d <= Math.floor(hi); d++) decades.push(d);
  return (
    <div class="card">
      <div class="card-head"><h3>Atomic levels</h3><span class="hint">grey: core, replaced by the pseudopotential</span></div>
      <svg class="levels" viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
        {decades.map((d) => (
          <g><line x1={pad.l} x2={W - pad.r} y1={Y(-(10 ** d))} y2={Y(-(10 ** d))} class="dos-grid" />
            <text x={pad.l - 6} y={Y(-(10 ** d)) + 4} class="dos-tick" text-anchor="end">−{10 ** d}</text></g>
        ))}
        <text x={12} y={H / 2} class="dos-label" transform={`rotate(-90 12 ${H / 2})`}>E (Ry, log)</text>
        {levels.map((x, i) => {
          const v = valence.includes(x.label), y = Y(x.e), x0 = pad.l + 10 + (i % 2) * 40;
          return (
            <g class={v ? 'lv-val' : 'lv-core'}>
              <line x1={x0} x2={x0 + 70} y1={y} y2={y} />
              <text x={x0 + 76} y={y + 4}>{x.label} {fmt(x.e, x.e < -10 ? 1 : 3)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
