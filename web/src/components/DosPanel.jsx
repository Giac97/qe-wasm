import { useRef, useState, useEffect } from 'preact/hooks';

/**
 * Vertical density-of-states panel that shares its energy axis with a neighbouring band plot.
 * `frame` = {top, height, min, max} as reported by <Plot onFrame>. Energies are already relative to the zero.
 * dos = {e, dos, idos}; overlays = [{label, color, dos}] (pinned results, dashed);
 * parts = [{label, color, dos}] (projected DOS of the same calculation, solid, with a legend).
 */
export function DosPanel({ dos, frame, overlays = [], parts = [], height }) {
  const host = useRef(null);
  const [w, setW] = useState(160);
  useEffect(() => {
    const ro = new ResizeObserver(() => setW(host.current.clientWidth));
    ro.observe(host.current);
    return () => ro.disconnect();
  }, []);
  if (!dos || !frame) return <div class="dos-panel" ref={host} style={{ height }} />;

  const { min, max } = frame;
  const inWin = (E) => E >= min && E <= max;
  const all = [dos, ...overlays.map((o) => o.dos)];
  const dmax = 1.08 * Math.max(...all.flatMap((d) => d.dos.filter((_, i) => inWin(d.e[i]))), 1e-9);
  const pad = { l: 6, r: 10 };
  const X = (v) => pad.l + (v / dmax) * (w - pad.l - pad.r);
  const Y = (E) => frame.top + ((max - E) / (max - min)) * frame.height;
  const line = (d, key = 'dos', scale = X) => d.e.map((E, i) => (inWin(E) ? `${scale(d[key][i]).toFixed(1)},${Y(E).toFixed(1)}` : null)).filter(Boolean).join(' ');

  // occupied part (E ≤ 0) as a filled area
  const occ = dos.e.map((E, i) => [E, dos.dos[i]]).filter(([E]) => inWin(E) && E <= 0);
  const area = occ.length ? `${X(0)},${Y(occ[0][0])} ${occ.map(([E, v]) => `${X(v).toFixed(1)},${Y(E).toFixed(1)}`).join(' ')} ${X(0)},${Y(occ[occ.length - 1][0])}` : '';

  // integrated DOS on its own horizontal scale (0 … max in window)
  const nmax = Math.max(...dos.idos.filter((_, i) => inWin(dos.e[i])), 1e-9);
  const XN = (n) => pad.l + (n / nmax) * (w - pad.l - pad.r);
  const ticks = niceTicks(dmax);

  return (
    <div class="dos-panel" ref={host} style={{ height }}>
      <svg width={w} height={height}>
        <line x1={pad.l} x2={pad.l} y1={frame.top} y2={frame.top + frame.height} class="dos-axis" />
        {ticks.map((t) => <g><line x1={X(t)} x2={X(t)} y1={frame.top} y2={frame.top + frame.height} class="dos-grid" />
          <text x={X(t)} y={frame.top + frame.height + 14} class="dos-tick">{t}</text></g>)}
        <text x={(w + pad.l - pad.r) / 2} y={frame.top + frame.height + 30} class="dos-label">DOS (states/eV)</text>
        {area && <polygon points={area} class="dos-occ" />}
        <polyline points={line(dos, 'idos', XN)} class="dos-idos" />
        <polyline points={line(dos)} class="dos-line" />
        {overlays.map((o) => <polyline points={line(o.dos)} class="dos-pin" style={{ stroke: o.color }}><title>{o.label}</title></polyline>)}
        {parts.map((o) => <polyline points={line(o.dos)} class="dos-part" style={{ stroke: o.color }}><title>{o.label}</title></polyline>)}
        {parts.map((o, i) => <text x={w - pad.r} y={frame.top + 28 + 13 * i} class="dos-part-label" style={{ fill: o.color }}>{o.label}</text>)}
        {inWin(0) && <line x1={pad.l} x2={w - pad.r} y1={Y(0)} y2={Y(0)} class="dos-zero" />}
        <text x={w - pad.r} y={frame.top + 12} class="dos-idos-label">┄ N(E), 0–{nmax.toFixed(0)} e</text>
        {dos.e[dos.e.length - 1] < max && (
          // above the highest computed band the DOS is unknown, not zero: shade it, label it on the left (the legend is on the right)
          <g class="dos-unknown">
            <rect x={pad.l} y={frame.top} width={w - pad.l - pad.r} height={Math.max(0, Y(dos.e[dos.e.length - 1]) - frame.top)} />
            <title>No bands were computed at these energies: add bands to see the DOS here</title>
          </g>
        )}
      </svg>
    </div>
  );
}

function niceTicks(max) {
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => max / s <= 4) || 50;
  const out = [];
  for (let t = step; t < max; t += step) out.push(+t.toFixed(2));
  return out;
}
