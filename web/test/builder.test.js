import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_STATE, catalogue, generate, readHeader, stepsFor, PROTOTYPES } from '../src/sandbox/builder.js';

const lib = JSON.parse(readFileSync(new URL('../public/pseudo-library/index.json', import.meta.url), 'utf8'));
const cat = catalogue(lib);
const gen = (patch) => generate({ ...DEFAULT_STATE, ...patch }, cat);

test('default state: diamond Si, LDA, experimental lattice constant', () => {
  const g = gen({});
  assert.deepEqual(g.errors, []);
  assert.match(g.input, /celldm\(1\) = 10\.26/);       // 5.431 Å
  assert.match(g.input, /Si\.pz-n-tm_pwlab\.1\.0\.UPF/);
  assert.equal(g.meta.metal, false);
  assert.match(g.input, /K_POINTS automatic\n {2}\d+ \d+ \d+ {2}1 1 1/);
});

test('header round trip and edit detection', () => {
  const g = gen({ proto: 'rocksalt', species: ['Mg', 'O'], functional: 'PBE' });
  const h = readHeader(g.input);
  assert.equal(h.intact, true);
  assert.equal(h.state.proto, 'rocksalt');
  assert.equal(readHeader(g.input.replace('ecutwfc', 'ecutwfc ')).intact, false);
  assert.equal(readHeader('&control\n/'), null);
});

test('metals get smearing, magnetism adds nspin, molecules get a box and Γ', () => {
  assert.match(gen({ proto: 'fcc', species: ['Al'] }).input, /occupations = 'smearing'/);
  const fe = gen({ proto: 'bcc', species: ['Fe'], functional: 'PBE', magnetism: true });
  assert.match(fe.input, /nspin = 2/);
  assert.match(fe.input, /ecutrho = 1080/);              // SSSP Fe recommendation
  const m = gen({ source: 'molecule', molecule: 'CH4', functional: 'LDA' });
  assert.match(m.input, /K_POINTS gamma/);
  assert.match(m.input, /assume_isolated = 'mt'/);
});

test('missing pseudopotentials are reported; every prototype generates with PBE', () => {
  assert.match(gen({ proto: 'fcc', species: ['Au'], functional: 'LDA' }).errors[0], /No LDA pseudopotential for Au/);
  for (const p of PROTOTYPES) {
    const g = gen({ proto: p.id, species: p.example, functional: 'PBE' });
    assert.deepEqual(g.errors, [], `${p.id}: ${g.errors}`);
    assert.ok(g.input.includes(`nat = ${p.sites(p.params || {}).length}`), p.id);
  }
});

test('bands plan has scf → nscf → bands; eos scales celldm(1) and CELL_PARAMETERS', () => {
  const b = stepsFor(gen({ task: 'bands' }));
  assert.deepEqual(b.steps.map((s) => s.label.split(' ')[0]), ['scf', 'nscf', 'bands']);
  assert.match(b.steps[2].input, /calculation = 'bands'/);
  const e = stepsFor(gen({ task: 'eos' }));
  assert.equal(e.jobs.length, 7);
  assert.match(e.jobs[0].input, /celldm\(1\) = 9\.85/);
  const sc = stepsFor(gen({ task: 'eos', supercell: [2, 1, 1] }));
  assert.match(sc.jobs[6].input, /CELL_PARAMETERS/);
  assert.notEqual(sc.jobs[0].input, sc.jobs[6].input);
});

test('supercell and too-close atoms', () => {
  const g = gen({ supercell: [2, 2, 2] });
  assert.match(g.input, /nat = 16/);
  assert.match(g.input, /ibrav = 0/);
  assert.match(gen({ a: 2.0 }).errors.join(), /only .* Å apart/);
});

test('metal guess: elements and intermetallics are metals, compounds with non-metals are not', () => {
  const metal = (proto, species) => gen({ proto, species, functional: 'PBE' }).meta.metal;
  assert.equal(metal('fcc', ['Al']), true);
  assert.equal(metal('cscl', ['Cs', 'Cl']), false);
  assert.equal(metal('perovskite', ['Sr', 'Ti', 'O']), false);
  assert.equal(metal('zincblende', ['Ga', 'As']), false);
  assert.equal(metal('diamond', ['Si']), false);
  assert.equal(metal('cscl', ['Cu', 'Zn']), true);
});

test('visualisation adds a pp.x step; an orbital above the occupied ones adds bands', async () => {
  const { stepsFor, VIZ } = await import('../src/sandbox/builder.js');
  const cat = catalogue(null);
  const homo = generate({ ...DEFAULT_STATE, viz: 'orbital' }, cat);
  const st = stepsFor(homo).steps;
  assert.equal(st.length, 2);
  assert.equal(st[1].program, 'pp');
  assert.match(st[1].input, /plot_num = 7\s+kpoint = 1, kband = 4/);   // Si diamond: 8 electrons → band 4
  assert.doesNotMatch(homo.input, /nbnd/);
  const lumo = generate({ ...DEFAULT_STATE, viz: 'orbital', vizBand: 5 }, cat);
  assert.match(lumo.input, /nbnd = 6/);
  assert.match(stepsFor(generate({ ...DEFAULT_STATE, viz: 'density' }, cat)).steps[1].input, /plot_num = 0/);
  assert.equal(stepsFor(generate({ ...DEFAULT_STATE, viz: 'density', task: 'bands' }, cat)).steps.length, 3);   // bands: no pp step
  assert.ok(generate({ ...DEFAULT_STATE, viz: 'spin' }, cat).warnings.some((w) => /magnetism/.test(w)));
  assert.equal(VIZ.spin.plot, 6);
});
