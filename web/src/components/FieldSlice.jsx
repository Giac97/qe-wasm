import { useEffect, useRef } from 'preact/hooks';
import { sample } from '../qe/cube.js';
import { elementOf } from '../qe/elements.js';

// perceptual sequential ramp (viridis-like) and a diverging blue–neutral–red ramp for differences
export const SEQ = [[68, 1, 84], [65, 68, 135], [42, 120, 142], [34, 168, 132], [122, 209, 81], [253, 231, 37]];
export const DIV = [[33, 102, 172], [103, 169, 207], [209, 229, 240], [247, 247, 247], [253, 219, 199], [239, 138, 98], [178, 24, 43]];
const at = (stops, t) => {
  const x = Math.min(Math.max(t, 0), 1) * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2), f = x - i;
  return stops[i].map((c, k) => c + f * (stops[i + 1][k] - c));
};
const gradient = (stops) => `linear-gradient(to top, ${stops.map((c) => `rgb(${c.join(',')})`).join(',')})`;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A scalar field on a plane through the crystal, with a fixed colour range (so maps of different iterations compare),
 * the atoms of the plane, and a colour bar.
 * field: cube-like {n, origin, cell, data} (bohr); plane {origin, u, v} (bohr); atoms [{s, pos}] (bohr);
 * range [lo, hi] in display units; scale: multiplies field values into display units; diverging: centre the ramp on 0.
 */
export function FieldSlice({ field, plane, atoms, cell, range, scale = 1, diverging = false, log = false, unit = '', width = 380, fmt = (x) => x.toPrecision(2) }) {
  const canvas = useRef(null);
  const W = width, H = Math.round(W * Math.hypot(...plane.v) / Math.hypot(...plane.u));
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !field) return;
    const g = cv.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(W * dpr), h = Math.round(H * dpr);
    cv.width = w; cv.height = h;
    const img = g.createImageData(w, h);
    const [lo, hi] = range;
    const stops = diverging ? DIV : SEQ;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = x / (w - 1), t = 1 - y / (h - 1);
      const r = [0, 1, 2].map((d) => plane.origin[d] + s * plane.u[d] + t * plane.v[d]);
      const val = sample(field, r) * scale;
      const c = at(stops, diverging ? 0.5 + val / (2 * Math.max(Math.abs(lo), Math.abs(hi)))
        : log ? Math.log(Math.max(val, lo) / lo) / Math.log(hi / lo) : (val - lo) / (hi - lo || 1));
      const p = 4 * (y * w + x);
      img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // atoms within 0.1 bohr of the plane, all periodic images inside the rectangle
    const nrm = cross(plane.u, plane.v), nn = Math.hypot(...nrm);
    const uu = dot(plane.u, plane.u), vv = dot(plane.v, plane.v);
    g.font = `600 ${11 * dpr}px Inter Variable, system-ui, sans-serif`;
    for (const a of atoms) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
      const p = [0, 1, 2].map((d) => a.pos[d] + i * cell[0][d] + j * cell[1][d] + k * cell[2][d] - plane.origin[d]);
      if (Math.abs(dot(p, nrm) / nn) > 0.1) continue;
      const s = dot(p, plane.u) / uu, t = dot(p, plane.v) / vv;
      if (s < -0.01 || s > 1.01 || t < -0.01 || t > 1.01) continue;
      const x = s * (w - 1), y = (1 - t) * (h - 1);
      g.beginPath(); g.arc(x, y, 4.5 * dpr, 0, 2 * Math.PI);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = 'rgba(0,0,0,.75)'; g.stroke();
      g.textAlign = x < 14 * dpr ? 'left' : x > w - 14 * dpr ? 'right' : 'center';
      g.lineWidth = 3 * dpr; g.strokeStyle = 'rgba(0,0,0,.55)';
      const ty = y < 16 * dpr ? y + 19 * dpr : y - 9 * dpr;
      g.strokeText(elementOf(a.s), x, ty);
      g.fillStyle = '#fff'; g.fillText(elementOf(a.s), x, ty);
    }
  }, [field, plane, range[0], range[1], scale, diverging, log, W, H]);
  const top = diverging ? Math.max(Math.abs(range[0]), Math.abs(range[1])) : range[1];
  const bottom = diverging ? -top : range[0];
  return (
    <div class="fslice">
      <canvas ref={canvas} style={{ aspectRatio: `${W} / ${H}` }} />
      <div class="fslice-bar">
        <div class="fslice-ramp" style={{ background: gradient(diverging ? DIV : SEQ) }} />
        <div class="fslice-ticks"><span>{(top > 0 && diverging ? '+' : '') + fmt(top)}</span>{diverging && <span>0</span>}<span>{fmt(bottom)}</span></div>
        <div class="fslice-unit">{unit}</div>
      </div>
    </div>
  );
}
