// SCF loop data: the per-iteration lines of pw.x output (parse.js) and the pwlab-scf-<iter>.dat reader (scfdump.js),
// on a synthetic dump written with the same record layout as pwlab_scf_dump in PW/src/electrons.f90.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, feed } from '../src/qe/parse.js';
import { readScfDump, diffField, rms } from '../src/qe/scfdump.js';

test('parse.js: Davidson passes, lowered threshold and accuracy per iteration', () => {
  const r = newRun();
  for (const l of [
    '     iteration #  1     ecut=    20.00 Ry     beta= 0.30',
    '     ethr =  1.00E-02,  avg # of iterations =  4.5',
    '     Threshold (ethr) on eigenvalues was too large:',
    '     ethr =  6.88E-04,  avg # of iterations =  1.6',
    '     total energy              =     -35.60010443 Ry',
    '     estimated scf accuracy    <       0.05877177 Ry',
    '     iteration #  2     ecut=    20.00 Ry     beta= 0.30',
    '     ethr =  7.35E-04,  avg # of iterations =  1.0',
    '     estimated scf accuracy    <       0.00188350 Ry',
  ]) feed(r, l);
  assert.equal(r.iterations.length, 2);
  assert.deepEqual(r.iterations[0].diag, [{ ethr: 1e-2, avg: 4.5 }, { ethr: 6.88e-4, avg: 1.6 }]);
  assert.equal(r.iterations[0].lowered, true);
  assert.equal(r.iterations[0].accuracy, 0.05877177);
  assert.equal(r.iterations[1].lowered, undefined);
  assert.deepEqual(r.iterations[1].diag, [{ ethr: 7.35e-4, avg: 1.0 }]);
});

/** A dump as gfortran/flang write it: each record framed by its byte length (int32, little-endian). */
function fakeDump({ n = [3, 4, 5], nr1x = 4, nks = 2, nbnd = 3 } = {}) {
  const [nr1, nr2, nr3] = n, nr2x = nr2, nnr = nr1x * nr2x * nr3;
  const recs = [];
  const rec = (bytes) => recs.push(bytes);
  const i32 = (a) => new Uint8Array(new Int32Array(a).buffer);
  const f64 = (a) => new Uint8Array(new Float64Array(a).buffer);
  const f32 = (a) => new Uint8Array(new Float32Array(a).buffer);
  rec(i32([1, 2, nr1, nr2, nr3, nr1x, nr2x, nnr, 1, nks, nbnd, 0]));
  const at = [[-0.5, 0, 0.5], [0, 0.5, 0.5], [-0.5, 0.5, 0]];
  rec(f64([10, ...at.flat(), 250, 8, 0.4, 1.1, -2.2, 0.9, -3.3, -0.1, -16.8, 0, 0.88]));
  rec(f64([0, 0, 0, 0.5, 0.5, 0.5, 0.75, 1.25]));
  rec(f64([0.1, 0.2, 0.3, 0.15, 0.25, 0.35, 0.75, 0.75, 0, 1.25, 1.25, 0]));
  // fields: value = 1000*field + 100*i + 10*j + k on the real grid, garbage in the padding (i = nr1 .. nr1x-1)
  const field = (f) => {
    const a = new Float32Array(nnr);
    for (let k = 0; k < nr3; k++) for (let j = 0; j < nr2x; j++) for (let i = 0; i < nr1x; i++) {
      a[i + j * nr1x + k * nr1x * nr2x] = i < nr1 ? 1000 * f + 100 * i + 10 * j + k : -999;
    }
    return f32(a);
  };
  for (let f = 0; f < 5; f++) rec(field(f));
  const parts = [];
  for (const r of recs) parts.push(i32([r.length]), r, i32([r.length]));
  const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

test('scfdump.js: header, energies, levels and fields in cube layout', () => {
  const d = readScfDump(fakeDump());
  assert.equal(d.iter, 2);
  assert.equal(d.nks, 2);
  assert.equal(d.nbnd, 3);
  assert.equal(d.metal, false);
  assert.equal(d.alat, 10);
  assert.deepEqual(d.cell[0], [-5, 0, 5]);
  assert.equal(d.nelec, 8);
  assert.equal(d.energies.ewld, -16.8);
  assert.equal(d.energies.ehartIn, 0.88);
  assert.deepEqual(d.xk[1], [0.5, 0.5, 0.5]);
  assert.deepEqual(d.wk, [0.75, 1.25]);
  assert.ok(Math.abs(d.et[1][2] - 0.35 * 13.605693122994) < 1e-9);
  assert.deepEqual(d.wg[1], [1.25, 1.25, 0]);
  // cube layout: data[(i * n2 + j) * n3 + k]; the nr1x padding is dropped
  const [n1, n2, n3] = d.rhoOut.n;
  assert.deepEqual([n1, n2, n3], [3, 4, 5]);
  assert.equal(d.rhoOut.data.length, 60);
  assert.equal(d.rhoOut.data[(2 * n2 + 3) * n3 + 4], 1000 + 234);
  assert.equal(d.vLoc.data[(1 * n2 + 0) * n3 + 2], 4000 + 102);
  assert.ok(!d.rhoIn.data.includes(-999));
  const diff = diffField(d.rhoOut, d.rhoIn);
  assert.ok(diff.data.every((x) => x === 1000));
  assert.equal(rms(diff), 1000);
});

test('scfdump.js: a damaged record is an error, not garbage', () => {
  const b = fakeDump();
  b[b.length - 1] ^= 0xff;
  assert.throws(() => readScfDump(b), /record marker/);
});
