// The landing page's animation: a real pw.x SCF run (Si, data from tools/landing-scf.mjs) played as a loop.
// A packet travels round five stations; the circular screen in the middle shows what that station does with this
// iteration's numbers: the density going in, the potential it makes, the Kohn–Sham levels, the density coming out,
// and the mismatch that mixing has to remove. Real data throughout: the mismatch fades because the run converges.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon.jsx';

// one station every STATION_MS; once converged: CONV_MS with the badge, then RESULTS_MS of results, then from the start
const STATION_MS = 1250, TRAVEL = 0.32, CONV_MS = 1700, RESULTS_MS = 8000;
const RY_EV = 13.605693122994;
const STATIONS = [
  { label: ['ρ', 'in'], title: 'Input density' },
  { label: ['V', 'eff'], title: 'Effective potential' },
  { label: ['Hψ=εψ'], title: 'Solve Kohn–Sham' },
  { label: ['ρ', 'out'], title: 'New density' },
  { label: ['mix'], title: 'Compare and mix' },
];
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const sup = (n) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c] ?? (c === '-' ? '⁻' : c)).join('');
export const pow10 = (x) => {
  if (!(x > 0)) return '—';
  const e = Math.floor(Math.log10(x));
  return `${(x / 10 ** e).toFixed(1)}×10${sup(e)}`;
};

// colour ramps (as in FieldSlice): viridis-like and blue–white–red
const SEQ = [[68, 1, 84], [65, 68, 135], [42, 120, 142], [34, 168, 132], [122, 209, 81], [253, 231, 37]];
const DIV = [[33, 102, 172], [103, 169, 207], [209, 229, 240], [247, 247, 247], [253, 219, 199], [239, 138, 98], [178, 24, 43]];
const lut = (stops) => Array.from({ length: 256 }, (_, v) => {
  const x = (v / 255) * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2), f = x - i;
  return stops[i].map((c, k) => Math.round(c + f * (stops[i + 1][k] - c)));
});
const LUT_SEQ = lut(SEQ), LUT_DIV = lut(DIV);
const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function prepare(d) {
  const its = d.iterations.map((it) => ({ ...it, rhoIn: decode(it.rhoIn), rhoOut: decode(it.rhoOut), diff: decode(it.diff) }));
  const v = its.flatMap((it) => it.veff), l = its.flatMap((it) => it.levels);
  return { ...d, its, vRange: [Math.min(...v), Math.max(...v)], lRange: [Math.min(...l) - 1, Math.max(...l) + 1] };
}

/** One frame of the circular screen. a: progress of this station's own animation (0…1). */
function draw(cv, D, iter, st, a) {
  const g = cv.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2), S = cv.width;
  g.clearRect(0, 0, S, S);
  const it = D.its[iter], prev = D.its[Math.max(iter - 1, 0)], last = D.its[D.its.length - 1];
  const heat = (bytes, table, alpha = 1) => {
    const off = draw.off ||= document.createElement('canvas');
    off.width = D.W; off.height = D.H;
    const og = off.getContext('2d'), img = og.createImageData(D.W, D.H);
    for (let p = 0; p < bytes.length; p++) { const c = table[bytes[p]]; img.data.set([c[0], c[1], c[2], 255], 4 * p); }
    og.putImageData(img, 0, 0);
    g.save(); g.globalAlpha = alpha; g.imageSmoothingQuality = 'high';
    const h = S, w = (S * D.W) / D.H;   // cover the circle, centred
    g.drawImage(off, (S - w) / 2, 0, w, h);
    g.restore();
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (const [u, vv] of D.atoms) { g.beginPath(); g.arc((S - w) / 2 + u * w, vv * h, 3.2 * dpr, 0, 2 * Math.PI); g.fill(); }
  };
  const panel = () => { g.fillStyle = css('--panel-2') || '#171d2a'; g.fillRect(0, 0, S, S); };
  const pad = S * 0.17;
  if (st === 0) heat(it.rhoIn, LUT_SEQ);
  else if (st === 3) { heat(it.rhoIn, LUT_SEQ); heat(it.rhoOut, LUT_SEQ, ease(a)); }
  else if (st === 4) heat(it.diff, LUT_DIV);
  else if (st === 1) {
    panel();
    const [lo, hi] = D.vRange, X = (k) => pad + ((S - 2 * pad) * k) / (it.veff.length - 1), Y = (v) => S - pad - ((S - 2 * pad) * (v - lo)) / (hi - lo);
    g.strokeStyle = css('--grid-strong'); g.setLineDash([3 * dpr, 4 * dpr]); g.lineWidth = dpr;
    for (const f of [1 / 6, 1 / 2]) { g.beginPath(); g.moveTo(X(f * (it.veff.length - 1)), pad * 0.7); g.lineTo(X(f * (it.veff.length - 1)), S - pad * 0.7); g.stroke(); }
    g.beginPath(); last.veff.forEach((v, k) => (k ? g.lineTo(X(k), Y(v)) : g.moveTo(X(k), Y(v)))); g.stroke();
    g.setLineDash([]); g.lineWidth = 2.6 * dpr; g.strokeStyle = css('--accent'); g.lineJoin = 'round';
    const n = Math.max(2, Math.round(ease(a) * it.veff.length));
    g.beginPath(); it.veff.slice(0, n).forEach((v, k) => (k ? g.lineTo(X(k), Y(v)) : g.moveTo(X(k), Y(v)))); g.stroke();
  } else if (st === 2) {
    panel();
    const [lo, hi] = D.lRange, Y = (e) => S - pad - ((S - 2 * pad) * (e - lo)) / (hi - lo);
    g.strokeStyle = css('--faint'); g.lineWidth = dpr;
    for (const e of last.levels) { g.beginPath(); g.moveTo(pad * 1.2, Y(e)); g.lineTo(S - pad * 1.2, Y(e)); g.stroke(); }
    it.levels.forEach((e, b) => {
      const y = Y(prev.levels[b] + (e - prev.levels[b]) * (iter ? ease(a) : 1));
      const occ = it.occ[b] > 0.5;
      g.strokeStyle = occ ? css('--accent') : css('--cyan');
      g.lineWidth = 3 * dpr; g.lineCap = 'round';
      g.setLineDash(occ ? [] : [5 * dpr, 4 * dpr]);
      g.beginPath(); g.moveTo(pad * 1.5, y); g.lineTo(S - pad * 1.5, y); g.stroke();
    });
    g.setLineDash([]);
  }
}

export function ScfHero() {
  const [D, setD] = useState(null);
  const [view, setView] = useState({ iter: 0, st: 0, done: false, results: false });
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const canvas = useRef(null), packet = useRef(null), progress = useRef(null), clock = useRef(0);
  useEffect(() => { import('./scf-si.json').then((m) => setD(prepare(m.default))); }, []);

  // the clock: one station every STATION_MS, a pause once converged, then again from the start
  useEffect(() => {
    if (!D) return;
    const total = D.its.length * 5 * STATION_MS;
    let raf, prevT = performance.now(), shown = '';
    const R = 136, C = 180;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      // rAF timestamps can be slightly older than the performance.now() taken when the effect started
      if (playing) clock.current = Math.max(0, clock.current + now - prevT);
      prevT = now;
      if (clock.current > total + CONV_MS + RESULTS_MS) clock.current = 0;
      const t = Math.min(clock.current, total - 1);
      const gs = Math.floor(t / STATION_MS), within = (t % STATION_MS) / STATION_MS;
      const iter = Math.floor(gs / 5), st = gs % 5, done = clock.current >= total, results = clock.current >= total + CONV_MS;
      // packet: travels from the previous station during the first part of the slot, then waits
      const ang = (k) => -Math.PI / 2 + (k * 2 * Math.PI) / 5;
      const move = st === 0 && iter === 0 ? 1 : ease(Math.min(1, within / TRAVEL));
      const A = ang(st - 1) + move * (ang(st) - ang(st - 1));
      packet.current?.setAttribute('transform', `translate(${C + R * Math.cos(A)} ${C + R * Math.sin(A)})`);
      // visible while travelling, then it fades into the station it reached
      if (packet.current) packet.current.style.opacity = String(done || (st === 0 && iter === 0) ? 0 : Math.max(0, 1 - Math.max(0, within - TRAVEL) / 0.08));
      // the arc follows the packet: it grows only while the packet travels, from one station to the next; a new
      // iteration starts with an empty arc once the packet is back at ρ_in
      if (progress.current) {
        const frac = done ? 1 : st === 0 ? (move >= 1 ? 0 : (4 + move) / 5) : (st - 1 + move) / 5;
        progress.current.style.strokeDashoffset = String(2 * Math.PI * R * (1 - frac));
      }
      // the station (highlight, caption, screen) changes when the packet arrives, not when it sets off
      let vIter = iter, vSt = st;
      if (move < 1) { if (st === 0) { vIter = iter - 1; vSt = 4; } else vSt = st - 1; }
      const a = move < 1 ? 1 : Math.min(1, (within - TRAVEL) / 0.5);
      const key = `${vIter}:${vSt}:${done}:${results}`;
      if (key !== shown) { shown = key; setView({ iter: vIter, st: vSt, done, results }); }
      // the screen animates during the first part of each stay
      if (canvas.current && (a < 1 || key !== draw.lastKey)) { draw.lastKey = key; draw(canvas.current, D, vIter, vSt, move < 1 ? 1 : a); }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [D, playing]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const size = () => { const s = Math.round(cv.clientWidth * Math.min(devicePixelRatio || 1, 2)); if (cv.width !== s) { cv.width = s; cv.height = s; draw.lastKey = null; } };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    size();
    return () => ro.disconnect();
  }, [D]);

  const jump = (iter) => { clock.current = iter * 5 * STATION_MS + 1; };
  const toResults = () => { if (D) clock.current = D.its.length * 5 * STATION_MS + CONV_MS + 1; };
  const step = (d) => { const gs = Math.floor(clock.current / STATION_MS) + d; clock.current = Math.max(0, gs) * STATION_MS + STATION_MS * (TRAVEL + 0.1); setPlaying(false); };
  const it = D?.its[view.iter];
  const R = 136, C = 180, circ = 2 * Math.PI * R;
  const lines = [
    view.iter === 0 ? 'free atoms, overlapped: the first guess' : `mixed from iteration ${view.iter}`,
    'V_ion + V_H[ρ] + V_xc[ρ]',
    'lowest states of H at every k-point',
    'ρ_out = Σ f |ψ|²',
    `ρ_out − ρ_in · accuracy ${it ? pow10(it.acc) : '—'} Ry`,
  ];
  return (
    <div class={'hero-scf' + (view.done ? ' done' : '') + (view.results ? ' results' : '')}>
      <div class="hero-ring-wrap">
        <svg class="hero-ring" viewBox="0 0 360 360" aria-hidden="true">
          <defs>
            <linearGradient id="hero-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="var(--accent)" /><stop offset="0.55" stop-color="var(--pink)" /><stop offset="1" stop-color="var(--cyan)" />
            </linearGradient>
            <filter id="hero-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="4" /></filter>
          </defs>
          <circle cx={C} cy={C} r={R} class="hero-track" />
          <circle ref={progress} cx={C} cy={C} r={R} class="hero-progress" stroke="url(#hero-grad)"
            style={{ strokeDasharray: circ, strokeDashoffset: circ }} transform={`rotate(-90 ${C} ${C})`} />
          {STATIONS.map((s, i) => {
            const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5, x = C + R * Math.cos(a), y = C + R * Math.sin(a);
            return (
              <g class={'hero-node' + (i === view.st && !view.done ? ' on' : '')} transform={`translate(${x} ${y})`}>
                <circle r="21" />
                <text y={s.label.length > 1 ? 3 : 4} class={s.label[0].length > 3 ? 'small' : ''}>{s.label[0]}{s.label[1] && <tspan dy="3.5" class="sub">{s.label[1]}</tspan>}</text>
              </g>
            );
          })}
          <g ref={packet} class="hero-packet">
            <circle r="9" class="glow" filter="url(#hero-glow)" /><circle r="5" class="dot" />
          </g>
        </svg>
        <canvas ref={canvas} class="hero-screen" />
        {view.done && !view.results && <div class="hero-converged"><Icon name="check" size={22} /><b>converged</b><span>{D?.energy.toFixed(6)} Ry</span></div>}
        {view.results && D && <Results D={D} />}
      </div>
      <div class="hero-caption" aria-live="polite">
        <div class="hero-step">
          <span class="hero-iter">{view.results ? 'results' : <>iteration {view.iter + 1}<small> / {D?.its.length ?? 7}</small></>}</span>
          <b>{view.results ? 'What the converged run gives' : view.done ? 'Self-consistent' : STATIONS[view.st].title}</b>
          <span class="hero-line">{view.results ? <>one SCF, many answers · <a href="#scf/Si">run it yourself →</a></>
            : view.done ? `ρ_out = ρ_in to ${pow10(D?.its.at(-1).acc)} Ry: done in ${D?.its.length} iterations` : lines[view.st]}</span>
        </div>
        <div class="hero-controls">
          <button class="icon-btn" onClick={() => step(-1)} aria-label="Previous step"><Icon name="left" size={15} /></button>
          <button class="icon-btn" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={14} /></button>
          <button class="icon-btn" onClick={() => step(1)} aria-label="Next step"><Icon name="right" size={15} /></button>
          <div class="hero-ticks" role="group" aria-label="Iterations">
            {(D?.its || []).map((x, i) => {
              const h = 0.18 + 0.82 * (Math.log10(x.acc) + 9) / 8;
              return <button class={'hero-tick' + (i === view.iter && !view.done ? ' on' : '') + (i < view.iter || view.done ? ' past' : '')}
                onClick={() => jump(i)} title={`iteration ${i + 1}: accuracy ${pow10(x.acc)} Ry`}><i style={{ height: `${Math.round(100 * Math.max(0.15, h))}%` }} /></button>;
            })}
          </div>
          <button class={'hero-results-btn' + (view.results ? ' on' : '')} onClick={toResults} title="Jump to the results">results</button>
        </div>
      </div>
    </div>
  );
}

/** The last stage: what this one SCF run computed, revealed one item after the other. */
function Results({ D }) {
  const r = D.results, E = D.energy;
  const terms = Object.entries(r.terms);
  const big = Math.max(...terms.map(([, v]) => Math.abs(v)), Math.abs(E));
  const bar = (v) => ({ width: `${(50 * Math.abs(v)) / big}%`, [v < 0 ? 'right' : 'left']: '50%' });
  const tiles = [
    { label: 'Total energy', value: `${E.toFixed(5)} Ry`, sub: `${((E * RY_EV) / r.nat).toFixed(1)} eV per atom` },
    { label: 'HOMO → LUMO', value: `${r.homo.toFixed(2)} → ${r.lumo.toFixed(2)} eV`, sub: `at ${r.nks} k-points; bands give the true gap` },
    { label: 'Pressure', value: `${r.pressure.toFixed(1)} kbar`, sub: r.pressure < 0 ? 'LDA prefers a slightly smaller cell' : 'LDA prefers a slightly larger cell' },
    { label: 'Bond charge', value: `${r.bondDensity.toFixed(2)} e/Å³`, sub: `${Math.round(r.bondDensity / r.voidDensity)}× the empty interstitial` },
  ];
  return (
    <div class="hero-results" role="group" aria-label="Results of the run">
      <div class="hero-results-head"><Icon name="check" size={15} /> {r.iterations} iterations · forces {r.force === 0 ? 'zero by symmetry' : r.force}</div>
      <div class="hero-results-tiles">
        {tiles.map((t, i) => (
          <div class="hero-result" style={{ animationDelay: `${0.15 + 0.35 * i}s` }}>
            <span>{t.label}</span><b>{t.value}</b><small>{t.sub}</small>
          </div>
        ))}
      </div>
      <div class="hero-terms" style={{ animationDelay: '1.6s' }}>
        {[...terms, ['total', E]].map(([k, v], i) => (
          <div class={'hero-term' + (k === 'total' ? ' total' : '')}>
            <span>{k}</span>
            <div class="hero-term-bar"><i class={v < 0 ? 'neg' : 'pos'} style={{ ...bar(v), animationDelay: `${1.7 + 0.15 * i}s` }} /></div>
            <b>{v > 0 ? '+' : ''}{v.toFixed(2)}</b>
          </div>
        ))}
        <div class="hero-terms-unit">energy terms, Ry</div>
      </div>
    </div>
  );
}
