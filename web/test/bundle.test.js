import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculationZip, programOf } from '../src/engine/bundle.js';
import { makeZip, crc32 } from '../src/engine/zip.js';

/** Read a zip (as written by makeZip) back: {name: {text, bytes, mode}}, checking every CRC. */
async function unzip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer);
  const end = buf.length - 22;
  assert.equal(dv.getUint32(end, true), 0x06054b50);
  const n = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const out = {};
  for (let k = 0; k < n; k++) {
    assert.equal(dv.getUint32(p, true), 0x02014b50);
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), local = dv.getUint32(p + 42, true), mode = dv.getUint32(p + 38, true) >>> 16;
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    let bytes = buf.subarray(start, start + csize);
    if (method === 8) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    assert.equal(crc32(bytes), crc, `CRC of ${name}`);
    out[name] = { bytes, text: new TextDecoder().decode(bytes), mode: mode & 0o777 };
    p += 46 + nlen;
  }
  return out;
}

test('crc32 of a known string', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('makeZip: stored and deflated entries round-trip', async () => {
  const big = 'ATOMIC_SPECIES\n'.repeat(500), bin = new Uint8Array([0, 1, 2, 255]);
  const z = await unzip(await makeZip([{ name: 'a/b.txt', data: big }, { name: 'x.bin', data: bin }, { name: 'ü.txt', data: '' }]));
  assert.equal(z['a/b.txt'].text, big);
  assert.deepEqual([...z['x.bin'].bytes], [0, 1, 2, 255]);
  assert.equal(z['ü.txt'].text, '');
});

const pw = (calc, upf) => `&control\n  calculation = '${calc}'\n/\n&system\n  ibrav = 2\n/\n&electrons\n/\nATOMIC_SPECIES\n  Si  0.0  ${upf}\nATOMIC_POSITIONS alat\n  Si 0 0 0\nK_POINTS gamma\n`;
const load = async (n) => { if (n === 'missing.UPF') throw new Error('not found'); return new TextEncoder().encode(`<UPF ${n}>`); };
const source = async (n) => (n.startsWith('Si') ? { name: 'pslibrary', license: 'GPL-2.0-or-later', license_url: 'https://x', reference: 'Dal Corso' } : null);

test('calculationZip: a run with outputs, pseudopotentials and run.sh', async () => {
  const steps = [
    { label: 'scf', program: 'pw', input: pw('scf', 'Si.UPF'), stdout: ['! total energy = -15.8 Ry'], xml: '<qes/>' },
    { label: 'PDOS', program: 'projwfc', input: "&projwfc\n  filpdos = 'x'\n/\n", stdout: ['done'], outputs: { 'x.pdos_tot': '0 1\n' } },
    { label: 'a × 1.013', program: 'pw', input: pw('scf', 'mine.UPF') },
  ];
  const z = await unzip(await calculationZip(steps, { title: 'Test', load, source }));
  assert.ok(z['inputs/01_scf.in'] && z['inputs/02_PDOS.in'] && z['inputs/03_a_1.013.in']);
  assert.equal(z['outputs/01_scf.out'].text, '! total energy = -15.8 Ry\n');
  assert.equal(z['outputs/01_scf/data-file-schema.xml'].text, '<qes/>');
  assert.equal(z['outputs/02_PDOS/x.pdos_tot'].text, '0 1\n');
  assert.equal(z['pseudo/Si.UPF'].text, '<UPF Si.UPF>');
  assert.match(z['pseudo/SOURCES.txt'].text, /Si\.UPF\n {2}source: {4}pslibrary\n {2}licence: {3}GPL-2\.0-or-later/);
  assert.match(z['pseudo/SOURCES.txt'].text, /mine\.UPF\n {2}source: {4}uploaded in the app; licence unknown/);
  const sh = z['run.sh'];
  assert.equal(sh.mode, 0o755);
  assert.match(sh.text, /"\$\{BIN\}pw\.x" < \.\.\/inputs\/01_scf\.in > 01_scf\.out/);
  assert.match(sh.text, /"\$\{BIN\}projwfc\.x" < \.\.\/inputs\/02_PDOS\.in > 02_PDOS\.out/);
  assert.match(sh.text, /ESPRESSO_PSEUDO="\$PWD\/pseudo"/);
  assert.match(z['README.txt'].text, /outputs\/ {3}what each step printed/);
});

test('calculationZip: inputs only, an ld1.x pseudopotential and a missing file', async () => {
  const steps = [
    { label: 'ld1', input: "&input\n  zed = 14.\n/\n&inputp\n  file_pseudopw = 'Si-new.UPF'\n/\n" },
    { label: 'scf', input: pw('scf', 'Si-new.UPF') },
    { label: 'other', input: pw('scf', 'missing.UPF') },
  ];
  const z = await unzip(await calculationZip(steps, { title: 'Test', load, source, note: 'Run it first.' }));
  assert.ok(!Object.keys(z).some((n) => n.startsWith('outputs/')));
  assert.ok(!z['pseudo/Si-new.UPF'], 'written by the ld1.x step, not loaded');
  assert.match(z['run.sh'].text, /ld1\.x" < \.\.\/inputs\/01_ld1\.in > 01_ld1\.out\ncp -f 'Si-new\.UPF' \.\.\/pseudo\//);
  assert.match(z['README.txt'].text, /not included: this calculation has not been run/);
  assert.match(z['README.txt'].text, /Run it first\./);
  assert.match(z['README.txt'].text, /could not be loaded\): missing\.UPF \(not found\)/);
});

test('programOf: from the first namelist', () => {
  assert.equal(programOf(pw('scf', 'x')), 'pw');
  assert.equal(programOf("! comment &input\n&projwfc\n/\n"), 'projwfc');
  assert.equal(programOf('&inputpp\n/\n&plot\n/\n'), 'pp');
  assert.equal(programOf('&input\n zed=14.\n/\n'), 'ld1');
});
