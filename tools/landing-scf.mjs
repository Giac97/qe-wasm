// Data for the landing page's SCF animation: a real pw.x run (Si, the "Inside the SCF loop" defaults) with
// PWLAB_SCF_DUMP set, reduced to what the animation draws. Regenerate after changing the dump format or the lesson defaults:
//   (cd DIR && PWLAB_SCF_DUMP=1 ESPRESSO_PSEUDO=web/public/pseudo node build/node/pw.x.js -i si.in > out)
//   node tools/landing-scf.mjs DIR > web/src/landing/scf-si.json
import { readFileSync, readdirSync } from 'node:fs';
import { readScfDump } from '../web/src/qe/scfdump.js';
import { sample } from '../web/src/qe/cube.js';

const dir = process.argv[2];
const RY = 13.605693122994, BOHR = 0.529177210903, PER_A3 = 1 / BOHR ** 3;
const files = readdirSync(dir).filter((f) => /^pwlab-scf-\d+\.dat$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
const dumps = files.map((f) => readScfDump(new Uint8Array(readFileSync(`${dir}/${f}`))));
const out = readFileSync(`${dir}/out`, 'utf8');
const acc = [...out.matchAll(/estimated scf accuracy\s+<\s+(\S+)/g)].map((m) => +m[1]);
const ener = [...out.matchAll(/^!?\s+total energy\s+=\s+(\S+) Ry/gm)].map((m) => +m[1]);
const final = +out.match(/^!\s+total energy\s+=\s+(\S+)/m)[1];

const a = Math.hypot(...dumps[0].cell[0]) * Math.SQRT2;              // fcc: |a1| = a/√2
const plane = { origin: [0, 0, -0.375 * a], u: [a, a, 0], v: [0, 0, a] };   // (1-10): the bond chains of diamond
const W = 64, H = 45;
const at = (p, s, t) => [0, 1, 2].map((d) => p.origin[d] + s * p.u[d] + t * p.v[d]);
const slice = (f) => { const v = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v.push(sample(f, at(plane, x / (W - 1), 1 - y / (H - 1)))); return v; };
const b64 = (arr) => Buffer.from(Uint8Array.from(arr)).toString('base64');

const rhoIn = dumps.map((d) => slice(d.rhoIn)), rhoOut = dumps.map((d) => slice(d.rhoOut));
const rhoMax = Math.max(...rhoIn.flat(), ...rhoOut.flat());
const diffs = rhoIn.map((r, i) => rhoOut[i].map((v, k) => v - r[k]));
const diffMax = Math.max(...diffs[0].map(Math.abs));
const q = (v) => Math.round(255 * Math.min(1, Math.max(0, v / rhoMax)));
const qd = (v) => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, v / diffMax)));

// V_eff along [111] through a bond (−a/8 … 5a/8), eV
const N = 72, line = (d) => Array.from({ length: N }, (_, k) => {
  const t = -0.125 + (0.75 * k) / (N - 1), r = [t * a, t * a, t * a];
  return +((sample(d.vLoc, r) + sample(d.vHxc, r)) * RY).toFixed(2);
});

// atoms of the plane, as fractions of the picture (same test as FieldSlice)
const cell = dumps[0].cell, sites = [[0, 0, 0], [a / 4, a / 4, a / 4]];
const nrm = [a * a, -a * a, 0], nn = Math.hypot(...nrm), atoms = [];
for (const s of sites) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
  const p = [0, 1, 2].map((c) => s[c] + i * cell[0][c] + j * cell[1][c] + k * cell[2][c] - plane.origin[c]);
  if (Math.abs((p[0] * nrm[0] + p[1] * nrm[1]) / nn) > 0.1) continue;
  const u = (p[0] * a + p[1] * a) / (2 * a * a), v = p[2] / a;
  if (u > -0.01 && u < 1.01 && v > -0.01 && v < 1.01) atoms.push([+u.toFixed(4), +(1 - v).toFixed(4)]);
}

// what a finished run tells you (the input asks for stress and forces: they come after the SCF, which they do not change)
const num = (re) => { const m = out.match(re); return m ? +m[1] : null; };
const hl = out.match(/highest occupied, lowest unoccupied level \(ev\):\s+(\S+)\s+(\S+)/);
const lastD = dumps[dumps.length - 1];
const results = {
  nat: 2, nks: num(/number of k points=\s+(\d+)/), nelec: lastD.nelec, iterations: dumps.length,
  homo: hl ? +hl[1] : null, lumo: hl ? +hl[2] : null,
  pressure: num(/P=\s*(\S+)/), force: num(/Total force =\s+(\S+)/),
  terms: { 'one-electron': num(/one-electron contribution =\s+(\S+)/), Hartree: num(/hartree contribution\s+=\s+(\S+)/),
    xc: num(/xc contribution\s+=\s+(\S+)/), Ewald: num(/ewald contribution\s+=\s+(\S+)/) },
  // valence density at the Si–Si bond centre (a/8 (1,1,1)) and at the empty tetrahedral site (a/2 (1,1,1)), e/Å³
  bondDensity: +(sample(lastD.rhoOut, [a / 8, a / 8, a / 8]) * PER_A3).toFixed(3),
  voidDensity: +(sample(lastD.rhoOut, [a / 2, a / 2, a / 2]) * PER_A3).toFixed(3),
};

const data = {
  system: 'Si', beta: 0.3, W, H, atoms, energy: final, results,
  rhoMax: +(rhoMax * PER_A3).toFixed(3),
  iterations: dumps.map((d, i) => ({
    acc: acc[i], e: ener[i] ?? final,
    rhoIn: b64(rhoIn[i].map(q)), rhoOut: b64(rhoOut[i].map(q)), diff: b64(diffs[i].map(qd)),
    veff: line(d),
    levels: d.et[0].map((e) => +e.toFixed(3)), occ: d.wg[0].map((w) => +(w / d.wk[0]).toFixed(2)),
  })),
};
process.stdout.write(JSON.stringify(data));
