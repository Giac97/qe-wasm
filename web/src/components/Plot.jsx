import { useEffect, useRef } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/** Axis styling shared by every chart. */
export function axis(label, extra = {}) {
  return {
    label,
    stroke: css('--muted'),
    grid: { stroke: css('--grid'), width: 1 },
    ticks: { stroke: css('--grid'), width: 1 },
    font: '11px var(--mono)',
    labelFont: '600 11px var(--sans)',
    ...extra,
  };
}

/** Tick labels for log-scaled axes: 1e-3 style. */
export const logValues = (u, vals) => vals.map((v) => (v == null ? '' : v >= 0.01 && v < 1000 ? String(+v.toPrecision(2)) : v.toExponential(0).replace('e', 'e')));

export const palette = () => [css('--accent'), css('--cyan'), css('--violet'), css('--green'), css('--pink')];

/**
 * Thin uPlot wrapper. `options(width)` builds the uPlot options, `data` is the
 * aligned data table. The chart is rebuilt when `rebuildKey` changes and
 * updated in place (setData) otherwise.
 * `onFrame({top, height, min, max})` reports, after every draw, where the plotting area sits
 * (CSS px relative to the component) and the y-range shown, so a sibling panel can align with it.
 */
export function Plot({ options, data, rebuildKey = '', height = 240, empty, onFrame }) {
  const host = useRef(null);
  const plot = useRef(null);
  const optsRef = useRef(options);
  optsRef.current = options;
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;
  const last = useRef('');

  const hasData = data && data[0] && data[0].length > 0;

  useEffect(() => {
    if (!hasData) return;
    const el = host.current;
    const build = () => {
      plot.current?.destroy();
      const opts = optsRef.current(el.clientWidth);
      const report = (u) => {
        if (!frameRef.current) return;
        const o = u.over.getBoundingClientRect(), h = el.parentNode.getBoundingClientRect();
        const f = { top: o.top - h.top, height: o.height, min: u.scales.y.min, max: u.scales.y.max };
        const key = JSON.stringify(f);
        if (key !== last.current) { last.current = key; frameRef.current(f); }
      };
      opts.hooks = { ...opts.hooks, draw: [...(opts.hooks?.draw || []), report] };
      plot.current = new uPlot({ ...opts, width: el.clientWidth, height }, data, el);
    };
    build();
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    return () => { ro.disconnect(); plot.current?.destroy(); plot.current = null; };
  }, [rebuildKey, hasData, height]);

  useEffect(() => {
    if (plot.current && hasData) plot.current.setData(data);
  }, [data]);

  return (
    <div class="plot" style={{ minHeight: height }}>
      {!hasData && <div class="plot-empty">{empty || 'Run the calculation to see data here'}</div>}
      <div ref={host} />
    </div>
  );
}
