import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elementOf } from '../src/qe/elements.js';

test('element symbols from species labels and file names', () => {
  const cases = { Cs: 'Cs', C: 'C', Co: 'Co', Fe1: 'Fe', H2: 'H', O_us: 'O', 'Si.pz-n-tm_pwlab.1.0.UPF': 'Si', 'ni_pbe_v1.4.uspp.F.UPF': 'Ni',
    'c_pbe_v1.2.uspp.F.UPF': 'C', 'cl_pbe_v1.4.uspp.F.UPF': 'Cl', Hf: 'Hf', S: 'S', Sn: 'Sn' };
  for (const [label, el] of Object.entries(cases)) assert.equal(elementOf(label), el, label);
});
