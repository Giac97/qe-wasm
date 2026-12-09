// "Download .zip" of a calculation: every input in the order it ran, the pseudopotentials they name (with their sources
// and licences), the app's output if the calculation has run, and run.sh to repeat it with native Quantum ESPRESSO.
import { makeZip } from './zip.js';
import { pseudosOf } from '../qe/input.js';

const PROGRAMS = { pw: 'pw.x', projwfc: 'projwfc.x', pp: 'pp.x', ld1: 'ld1.x' };

/** QE program an input is written for, from its first namelist. */
export function programOf(input) {
  const nl = (/^\s*&(\w+)/m.exec(input.replace(/^\s*!.*$/gm, '')) || [])[1]?.toLowerCase();
  return { projwfc: 'projwfc', inputpp: 'pp', input: 'ld1' }[nl] || 'pw';
}

// file-name part from a step label: "C1 x−" → "C1_x-"
const slug = (s) => s.replace(/−/g, '-').replace(/[^\w.+-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'step';
const ldPseudos = (input) => [...input.matchAll(/file_pseudopw\s*=\s*['"]([^'"]+)['"]/gi)].map((m) => m[1]);

/**
 * steps: [{label, program?, input, stdout?: string[], outputs?: {name: text}, xml?, error?}] — with stdout when they ran.
 * o: {title, link, version, note, load(name) → Uint8Array, source(name) → {name, license, license_url, reference} | null,
 *     extra: {files: [{name, data, mode?}], run: [shell lines, run in native/ after the steps], readme: [lines]}}
 * Returns a Blob (application/zip).
 */
export async function calculationZip(steps, o) {
  const files = [];
  const ran = steps.some((s) => s.stdout);
  const names = steps.map((s, i) => `${String(i + 1).padStart(2, '0')}_${slug(s.label || s.program || 'pw')}`);
  const prog = steps.map((s) => s.program || programOf(s.input));

  steps.forEach((s, i) => {
    files.push({ name: `inputs/${names[i]}.in`, data: s.input.endsWith('\n') ? s.input : s.input + '\n' });
    if (s.stdout) files.push({ name: `outputs/${names[i]}.out`, data: s.stdout.join('\n') + '\n' });
    if (s.xml && prog[i] === 'pw') files.push({ name: `outputs/${names[i]}/data-file-schema.xml`, data: s.xml });
    for (const [f, text] of Object.entries(s.outputs || {})) files.push({ name: `outputs/${names[i]}/${f}`, data: text });
  });

  // pseudopotentials: what the pw.x steps name, except files an ld1.x step of this calculation writes
  const made = new Set(steps.flatMap((s, i) => (prog[i] === 'ld1' ? ldPseudos(s.input) : [])));
  const wanted = [...new Set(steps.flatMap((s, i) => (prog[i] === 'pw' ? pseudosOf(s.input) : [])))].filter((n) => !made.has(n));
  const sources = [], missing = [];
  for (const n of wanted) {
    try {
      files.push({ name: `pseudo/${n}`, data: await o.load(n) });
      const src = await o.source?.(n);
      sources.push(src
        ? `${n}\n  source:    ${src.name}\n  licence:   ${src.license}${src.license_url ? ` (${src.license_url})` : ''}\n  reference: ${src.reference}`
        : `${n}\n  source:    uploaded in the app; licence unknown`);
    } catch (e) {
      missing.push(`${n} (${e.message})`);
    }
  }
  if (made.size) sources.push(...[...made].map((n) => `${n}\n  written by the ld1.x step of this calculation (run.sh makes it again)`));
  if (sources.length) files.push({ name: 'pseudo/SOURCES.txt', data: 'Pseudopotentials of this calculation, unmodified.\n\n' + sources.join('\n\n') + '\n' });

  // run.sh: the steps in order, in native/, sharing one outdir like the app's runs do
  const run = steps.map((s, i) => {
    const line = `echo "${names[i]}"; "\${BIN}${PROGRAMS[prog[i]]}" < ../inputs/${names[i]}.in > ${names[i]}.out`;
    return prog[i] === 'ld1' ? [line, ...ldPseudos(s.input).map((f) => `cp -f '${f}' ../pseudo/`)].join('\n') : line;
  });
  files.push({
    mode: 0o755, name: 'run.sh', data: `#!/bin/sh
# Repeat this calculation with native Quantum ESPRESSO: the programs on PATH, or QE_BIN=/path/to/qe/bin sh run.sh
# Outputs go to native/. The inputs name no pseudo_dir or outdir: ESPRESSO_PSEUDO and ESPRESSO_TMPDIR set them.
set -e
cd "$(dirname "$0")"
BIN=\${QE_BIN:+$QE_BIN/}
mkdir -p native/tmp
export ESPRESSO_PSEUDO="$PWD/pseudo" ESPRESSO_TMPDIR="$PWD/native/tmp" OMP_NUM_THREADS=\${OMP_NUM_THREADS:-1}
cd native
${[...run, ...(o.extra?.run || [])].join('\n')}
`,
  });

  const lines = [
    `Plane-Wave Lab · ${o.title}`,
    `Saved ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC${o.link ? ` from ${o.link}` : ''}`,
    `Quantum ESPRESSO compiled to WebAssembly${o.version ? ` (programs build ${o.version})` : ''}.`,
    '',
    `inputs/    the ${steps.length} input file${steps.length > 1 ? 's' : ''}, numbered in the order ${ran ? 'they ran' : 'they would run'} (${[...new Set(prog)].map((p) => PROGRAMS[p]).join(', ')})`,
    ran ? 'outputs/   what each step printed in the app (and files written by post-processing steps)'
      : 'outputs/   not included: this calculation has not been run in the app with these inputs',
    `pseudo/    the pseudopotentials the inputs name; sources and licences in pseudo/SOURCES.txt`,
    'run.sh     runs every step again with native QE (results in native/): sh run.sh',
    '',
    'Atomic masses of 0.0 in ATOMIC_SPECIES make pw.x use its standard atomic weights.',
  ];
  if (o.extra?.readme?.length) lines.push('', ...o.extra.readme);
  if (o.note) lines.push('', o.note);
  if (missing.length) lines.push('', `Not included (could not be loaded): ${missing.join(', ')}`);
  files.push(...(o.extra?.files || []));
  files.unshift({ name: 'README.txt', data: lines.join('\n') + '\n' });
  return makeZip(files);
}
