import { RY_EV } from '../qe/parse.js';

export const fmt = (x, d = 4) => (x == null || Number.isNaN(x) ? '—' : x.toFixed(d));

/** Result tiles; `mini` is the compact form used inside the "Last run" card. */
export function Tiles({ items, mini = false }) {
  return (
    <div class={'tiles' + (mini ? ' mini' : '')}>
      {items.filter(Boolean).map((t) => (
        <div class={'tile' + (t.accent && !mini ? ' tile-accent' : '') + (t.wide ? ' tile-wide' : '')} title={t.help || t.label}>
          <div class="tile-label">{t.label}</div>
          <div class="tile-value">{t.value}<span class="tile-unit">{t.unit}</span></div>
          {t.sub && <div class="tile-sub">{t.sub}</div>}
        </div>
      ))}
    </div>
  );
}

/** Generic summary of a parsed pw.x run. */
export function runTiles(r) {
  if (!r) return [];
  const gap = r.homo != null && r.lumo != null ? r.lumo - r.homo : null;
  return [
    r.energy != null && { label: 'Total energy', value: fmt(r.energy, 6), unit: ' Ry', sub: `${fmt(r.energy * RY_EV, 3)} eV`, accent: true, help: 'Kohn–Sham total energy of the last converged SCF cycle' },
    r.fermi != null && { label: 'Fermi energy', value: fmt(r.fermi, 3), unit: ' eV', help: 'Chemical potential of the electrons (metals / smearing)' },
    r.homo != null && { label: r.lumo != null ? 'HOMO / LUMO' : 'Highest occupied', value: r.lumo != null ? `${fmt(r.homo, 2)} / ${fmt(r.lumo, 2)}` : fmt(r.homo, 3), unit: ' eV', sub: gap != null ? `gap on this k-grid ${fmt(gap, 3)} eV` : null },
    r.pressure != null && { label: 'Pressure', value: fmt(r.pressure, 2), unit: ' kbar', help: 'From the stress tensor: P = −Tr σ / 3' },
    r.force != null && { label: 'Total force', value: fmt(r.force, 5), unit: ' Ry/bohr' },
    r.scf.length > 0 && { label: 'SCF iterations', value: r.scf.map((s) => s.iters).reduce((a, b) => a + b, 0), unit: '', sub: r.scf.length > 1 ? `${r.scf.length} SCF cycles` : null },
    r.nks != null && { label: 'k-points', value: r.nks, unit: '', sub: r.nelec != null ? `${r.nelec} electrons, ${r.nbnd} bands` : null, help: 'Irreducible k-points after symmetry reduction' },
    r.wall && { label: 'Wall time', value: r.wall, unit: '' },
  ];
}

/** Kohn–Sham levels at each k-point, drawn as a little level diagram. */
/** About five round tick values covering lo…hi (steps of 1, 2, 2.5 or 5 × 10ⁿ). */
export function niceTicks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/**
 * Kohn–Sham levels per k-point. The drawing is always 640 units wide (columns share it), so text keeps its size
 * however many k-points there are.
 */
export function LevelDiagram({ run, max = 16 }) {
  if (!run?.bands?.e.length) return <div class="plot" style={{ minHeight: 200 }}><div class="plot-empty">Eigenvalues appear after the run</div></div>;
  const k = run.bands.k.slice(0, max), e = run.bands.e.slice(0, max);
  // metals: occupied up to the Fermi level; insulators: the lowest nelec/2 bands
  const occ = run.nelec ? Math.round(run.nelec / 2) : e[0].length;
  const occupied = (v, b) => (run.fermi != null ? v <= run.fermi : b < occ);
  const all = e.flat();
  const lo = Math.min(...all) - 1, hi = Math.max(...all) + 1;
  const W = 640, H = 260, cw = W / e.length;
  const y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 44);
  return (
    <svg class="levels" viewBox={`-44 0 ${W + 70} ${H}`} preserveAspectRatio="xMidYMid meet">
      {niceTicks(lo, hi).map((v) => <g><line x1={-4} x2={W} y1={y(v)} y2={y(v)} class="lv-grid" /><text x={-8} y={y(v) + 3} class="lv-tick">{v}</text></g>)}
      {e.map((levels, i) => (
        <g>
          {levels.map((v, b) => <line x1={i * cw + 0.15 * cw} x2={i * cw + 0.85 * cw} y1={y(v)} y2={y(v)} class={occupied(v, b) ? 'lv-occ' : 'lv-empty'} />)}
          {(e.length <= 12 || i % 2 === 0) && <text x={i * cw + cw / 2} y={H - 5} class="lv-k">k{i + 1}</text>}
          <title>k = ({k[i].map((c) => c.toFixed(3)).join(', ')}) 2π/a</title>
        </g>
      ))}
      {run.fermi != null && (
        <g><line x1={0} x2={W} y1={y(run.fermi)} y2={y(run.fermi)} class="lv-fermi" /><text x={W + 4} y={y(run.fermi) + 3} class="lv-tick" style={{ textAnchor: 'start' }}>E_F</text></g>
      )}
      <text x={-42} y={12} class="lv-tick" style={{ textAnchor: 'start' }}>eV</text>
      {run.bands.k.length > max && <text x={W} y={12} class="lv-tick">first {max} of {run.bands.k.length} k-points</text>}
    </svg>
  );
}

/** "exp. 5.431 Å (20 °C)" with a link to the page the value was read from. */
export function Ref({ r, digits }) {
  if (!r) return <span>no reference value</span>;
  const v = Array.isArray(r.value) ? r.value.join(' / ') : digits != null ? r.value.toFixed(digits) : r.value;
  return (
    <span>
      exp. {v} {r.unit}{r.note ? ` (${r.note})` : ''}
      <a class="ref-src" href={r.src} target="_blank" rel="noreferrer" title={`Source: ${r.src}${r.fromSummary ? ' (value taken from a page summary; verify)' : ''}`}>↗</a>
    </span>
  );
}

/** Relative deviation in percent, signed: "−0.4%". */
export const dev = (x, ref) => (x == null || !ref ? null : `${((x / ref.value - 1) * 100).toFixed(1).replace('-', '−')}%`);
