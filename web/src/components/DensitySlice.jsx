import { useEffect, useRef, useState } from 'preact/hooks';
import { sample } from '../qe/cube.js';
import { elementOf } from '../qe/elements.js';

const BOHR = 0.529177210903;   // Å
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// perceptual dark → bright colour ramp (viridis-like), sampled at 6 stops
const RAMP = [[68, 1, 84], [65, 68, 135], [42, 120, 142], [34, 168, 132], [122, 209, 81], [253, 231, 37]];
const ramp = (t) => {
  const x = Math.min(Math.max(t, 0), 1) * (RAMP.length - 1), i = Math.min(Math.floor(x), RAMP.length - 2), f = x - i;
  return RAMP[i].map((c, k) => c + f * (RAMP[i + 1][k] - c));
};

/**
 * Electron density on a plane through the crystal, as a colour map with the atoms in the plane.
 * cube: from readCube (bohr); plane: {origin, u, v} in bohr (u, v span the shown rectangle); atoms: [{s, pos (bohr)}] in the cell.
 */
export function DensitySlice({ cube, plane, atoms, cell, title, heading = 'Valence electron density', extra = null }) {
  const canvas = useRef(null);
  const [log, setLog] = useState(false);
  const W = 460, H = Math.round(W * Math.hypot(...plane.v) / Math.hypot(...plane.u));
  const [range, setRange] = useState(null);

  useEffect(() => {
    const cv = canvas.current, g = cv.getContext('2d');
    const dpr = Math.min(devicePixelRatio, 2), w = Math.round(W * dpr), h = Math.round(H * dpr);
    cv.width = w; cv.height = h;
    const vals = new Float32Array(w * h);
    let max = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = x / (w - 1), t = 1 - y / (h - 1);
      const r = [0, 1, 2].map((d) => plane.origin[d] + s * plane.u[d] + t * plane.v[d]);
      const val = sample(cube, r);
      vals[y * w + x] = val;
      if (val > max) max = val;
    }
    const lo = max * 1e-3;
    const scale = (val) => (log ? Math.log(Math.max(val, lo) / lo) / Math.log(max / lo) : val / max);
    const img = g.createImageData(w, h);
    for (let p = 0; p < w * h; p++) {
      const [r, gg, b] = ramp(scale(vals[p]));
      img.data[4 * p] = r; img.data[4 * p + 1] = gg; img.data[4 * p + 2] = b; img.data[4 * p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // atoms within 0.1 bohr of the plane (all periodic images that fall inside the rectangle)
    const nrm = cross(plane.u, plane.v), nn = Math.hypot(...nrm);
    const uu = dot(plane.u, plane.u), vv = dot(plane.v, plane.v);
    g.font = `${11 * dpr}px var(--sans, sans-serif)`;
    g.textAlign = 'center';
    for (const at of atoms) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
      const p = [0, 1, 2].map((d) => at.pos[d] + i * cell[0][d] + j * cell[1][d] + k * cell[2][d] - plane.origin[d]);
      if (Math.abs(dot(p, nrm) / nn) > 0.1) continue;
      const s = dot(p, plane.u) / uu, t = dot(p, plane.v) / vv;
      if (s < -0.01 || s > 1.01 || t < -0.01 || t > 1.01) continue;
      const x = s * (w - 1), y = (1 - t) * (h - 1);
      g.beginPath(); g.arc(x, y, 5 * dpr, 0, 2 * Math.PI);
      g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = '#000'; g.stroke();
      // label above the atom, or below it at the top edge; kept inside the canvas horizontally
      g.textAlign = x < 12 * dpr ? 'left' : x > w - 12 * dpr ? 'right' : 'center';
      g.fillStyle = '#fff'; g.fillText(elementOf(at.s), x, y < 16 * dpr ? y + 18 * dpr : y - 8 * dpr);
    }
    setRange({ max: max / BOHR ** 3 });
  }, [cube, plane, log]);

  return (
    <div class="card">
      <div class="card-head">
        <h3>{heading}</h3>
        <span class="hint">{title}</span>
        {extra}
        <div class="view-toggle" style={{ marginLeft: 'auto' }}>
          <button class={!log ? 'on' : ''} onClick={() => setLog(false)}>linear</button>
          <button class={log ? 'on' : ''} onClick={() => setLog(true)}>log</button>
        </div>
      </div>
      <div class="slice">
        <canvas ref={canvas} style={{ width: W + 'px', height: H + 'px' }} />
        <div class="slice-bar">
          <div class="slice-ramp" style={{ background: `linear-gradient(to top, ${RAMP.map((c) => `rgb(${c.join(',')})`).join(',')})` }} />
          <div class="slice-ticks"><span>{range ? range.max.toFixed(2) : ''}</span><span>{log ? (range ? (range.max / 1000).toFixed(4) : '') : '0'}</span></div>
          <div class="slice-unit">e/Å³{log ? ' (log)' : ''}</div>
        </div>
      </div>
    </div>
  );
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
