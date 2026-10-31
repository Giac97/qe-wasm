import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { readOutputXml } from '../src/qe/xml.js';

const f = new URL('./fixtures/si-nscf16.xml', import.meta.url);

test('reads eigenvalues and weights from an nscf run (Si, 16³ grid)', { skip: !existsSync(f) }, () => {
  const r = readOutputXml(readFileSync(f, 'utf8'));
  assert.equal(r.nelec, 8);
  assert.equal(r.nbnd, 8);
  assert.equal(r.lsda, false);
  assert.equal(r.kpts.length, 145);
  assert.equal(r.eigenvalues.length, 145);
  assert.ok(r.eigenvalues.every((e) => e.length === 8));
  assert.ok(Math.abs(r.weights.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // the highest occupied level is the top of band 4 at Γ
  assert.ok(Math.abs(r.homo - r.eigenvalues[0][3]) < 1e-6);
});
