import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSteps, joinSteps, isWorkflow } from '../src/qe/workflow.js';

const scf = "&control\n  calculation = 'scf'\n/\n";
const nscf = "&control\n  calculation = 'nscf'\n/\n";
const bands = "&control\n  calculation = 'bands'\n/\n";

test('a plain input is one step', () => {
  assert.equal(isWorkflow(scf), false);
  assert.deepEqual(splitSteps(scf), [{ label: 'pw.x', input: scf }]);
  assert.equal(joinSteps([{ label: 'pw.x', input: scf }]), scf);
});

test('round trip of a three-step workflow; leading comments stay with step 1', () => {
  const steps = [{ label: 'scf', input: scf }, { label: 'nscf 12³', input: nscf }, { label: 'bands', input: bands }];
  const text = joinSteps(steps, '! header line\n');
  assert.equal(isWorkflow(text), true);
  const back = splitSteps(text);
  assert.deepEqual(back.map((s) => s.label), ['scf', 'nscf 12³', 'bands']);
  assert.equal(back[0].input, '! header line\n' + scf);
  assert.equal(back[1].input, nscf);
  assert.equal(back[2].input, bands);
});

test('non-comment text before the first marker is rejected', () => {
  assert.throws(() => splitSteps('&control\n/\n! ==== step 1: scf ====\n' + scf));
});

test('pathFromKpoints: corners become ticks, jumps merge labels', async () => {
  const { pathFromKpoints } = await import('../src/qe/analysis.js');
  const seg = (a, b, n) => [...Array(n)].map((_, i) => a.map((c, j) => c + ((b[j] - c) * i) / n));
  const k = [...seg([0, 0, 0], [1, 0, 0], 4), ...seg([1, 0, 0], [1, 0.5, 0], 2), [1, 0.5, 0], [0, 0, 1], [0, 0, 0.5], [0, 0, 0]];
  const p = pathFromKpoints(k);
  assert.equal(p.x.length, k.length);
  assert.deepEqual(p.ticks.map((t) => t.label), ['Γ', '(1,0,0)', '(1,½,0)|(0,0,1)', 'Γ']);
  assert.ok(Math.abs(p.ticks[1].x - 1) < 1e-12);
});

test('steps can name another program', () => {
  const text = "! ==== step 1: scf ====\n&control\n/\n! ==== step 2: PDOS [projwfc] ====\n&projwfc\n/\n";
  const st = splitSteps(text);
  assert.deepEqual(st.map((s) => [s.label, s.program]), [['scf', undefined], ['PDOS', 'projwfc']]);
  assert.equal(joinSteps(st), text);
  assert.equal(joinSteps([{ label: 'x', input: '&inputpp\n/\n', program: 'pp' }]), '! ==== step 1: x [pp] ====\n&inputpp\n/\n');
});
