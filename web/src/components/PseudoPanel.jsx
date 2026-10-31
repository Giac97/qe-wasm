import { useEffect, useState } from 'preact/hooks';
import { userPseudos, pseudosOf, pseudoLibrary } from '../engine/engine.js';
import { setParam, setSpeciesFile } from '../qe/input.js';
import { elementOf } from '../qe/elements.js';
import bundled from '../pseudos.json' with { type: 'json' };

// periodic table positions [row, column] for Z = 1..86 (lanthanides are not offered)
const TABLE = 'H:1:1 He:1:18 Li:2:1 Be:2:2 B:2:13 C:2:14 N:2:15 O:2:16 F:2:17 Ne:2:18 Na:3:1 Mg:3:2 Al:3:13 Si:3:14 P:3:15 S:3:16 Cl:3:17 Ar:3:18 ' +
  'K:4:1 Ca:4:2 Sc:4:3 Ti:4:4 V:4:5 Cr:4:6 Mn:4:7 Fe:4:8 Co:4:9 Ni:4:10 Cu:4:11 Zn:4:12 Ga:4:13 Ge:4:14 As:4:15 Se:4:16 Br:4:17 Kr:4:18 ' +
  'Rb:5:1 Sr:5:2 Y:5:3 Zr:5:4 Nb:5:5 Mo:5:6 Tc:5:7 Ru:5:8 Rh:5:9 Pd:5:10 Ag:5:11 Cd:5:12 In:5:13 Sn:5:14 Sb:5:15 Te:5:16 I:5:17 Xe:5:18 ' +
  'Cs:6:1 Ba:6:2 Hf:6:4 Ta:6:5 W:6:6 Re:6:7 Os:6:8 Ir:6:9 Pt:6:10 Au:6:11 Hg:6:12 Tl:6:13 Pb:6:14 Bi:6:15 Po:6:16 At:6:17 Rn:6:18';
export const CELLS = TABLE.split(' ').map((c) => { const [el, r, col] = c.split(':'); return { el, r: +r, c: +col }; });

const heavy = (c) => c.wfc > 60 || c.rho > 600;
const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);

// where the bundled files come from (docs/PSEUDO-LICENSES.md); shown like the sources of library entries
const BUNDLED_SOURCE = (file) => (/_psl\./.test(file)
  ? { name: 'pslibrary 1.0.0, generated with ld1.x', license: 'GPL-2.0-or-later', license_url: 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.en.html', reference: 'A. Dal Corso, Comput. Mater. Sci. 95, 337 (2014)' }
  : /_pwlab\./.test(file)
    ? { name: 'Plane-Wave Lab recipe (Troullier–Martins), generated with ld1.x', license: 'GPL-3.0-or-later', license_url: 'https://www.gnu.org/licenses/gpl-3.0.en.html', reference: 'recipe in the file (PP_INPUTFILE)' }
    : null);

/** All options for every element: bundled LDA files and library entries. */
function catalogue(lib) {
  const opts = {};
  const add = (el, o) => (opts[el] ||= []).push(o);
  for (const p of bundled) add(p.element, { origin: 'bundled', set: 'Bundled LDA', element: p.element, file: p.file, functional: p.functional, type: p.type, zValence: p.zValence, cutoffs: p.cutoffs.normal, size: p.size, note: p.note, src: BUNDLED_SOURCE(p.file) });
  for (const s of lib?.sets || [])
    for (const e of s.entries) add(e.element, { origin: 'library', set: s.title, setId: s.id, ...e, src: lib.sources[e.source] });
  for (const name of userPseudos.keys()) add(elementOf(name), { origin: 'uploaded', set: 'Uploaded', file: name });
  return opts;
}

export function PseudoPanel({ input, onInput, version, onUpload }) {
  const [lib, setLib] = useState(null);
  const [el, setEl] = useState(null);
  const [fn, setFn] = useState('all');
  useEffect(() => { pseudoLibrary().then(setLib); }, []);
  const opts = catalogue(lib);
  const byFile = Object.fromEntries(Object.values(opts).flat().map((o) => [o.file, o]));
  const used = pseudosOf(input).map((f) => ({ file: f, opt: byFile[f] }));
  const functionals = [...new Set(used.map((u) => u.opt?.functional).filter(Boolean))];

  const onFiles = async (files) => {
    for (const f of files) userPseudos.set(f.name, new Uint8Array(await f.arrayBuffer()));
    onUpload();
  };
  const recommended = () => {
    const known = used.filter((u) => u.opt?.cutoffs);
    if (!known.length) return;
    const wfc = Math.max(...known.map((u) => u.opt.cutoffs.wfc));
    const rho = Math.max(...known.map((u) => u.opt.cutoffs.rho), 4 * wfc);
    let t = setParam(input, 'system', 'ecutwfc', wfc);
    t = setParam(t, 'system', 'ecutrho', rho);
    onInput(t);
  };
  const usedElements = new Set(used.map((u) => u.opt?.element ?? elementOf(u.file)));
  const speciesElements = new Set((input.match(/ATOMIC_SPECIES[^\n]*\n([\s\S]*?)(?=\n\s*[A-Z_]{4,}|$)/i)?.[1] || '')
    .split('\n').map((l) => l.trim().split(/\s+/)[0]).filter(Boolean).map(elementOf));
  const show = (o) => fn === 'all' || o.functional === fn || o.origin === 'uploaded';

  return (
    <div class="pseudos" data-v={version}>
      <h4>Used by this input</h4>
      <table class="pp-used">
        <tbody>
          {used.map(({ file, opt }) => (
            <tr class={opt ? '' : 'missing'}>
              <td><code>{file}</code></td>
              <td>{opt ? `${opt.functional || ''} ${opt.type || ''}` : 'not available'}</td>
              <td>{opt?.cutoffs ? `${opt.cutoffs.wfc} / ${opt.cutoffs.rho} Ry` : ''}</td>
              <td class="pp-origin">{opt ? (opt.origin === 'library' ? opt.set : opt.origin) : <em>add it below</em>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div class="pp-actions">
        <button class="ghost small" onClick={recommended} disabled={!used.some((u) => u.opt?.cutoffs)}
          title="ecutwfc and ecutrho = largest recommended values among the pseudopotentials used">Set recommended cutoffs</button>
        {functionals.length > 1 && <span class="pp-warn">⚠ mixed functionals ({functionals.join(' + ')}): use one family for all species</span>}
      </div>

      <div class="pp-head">
        <h4>Find a pseudopotential</h4>
        <div class="segmented">
          {['all', 'LDA', 'PBE'].map((f) => <button type="button" class={fn === f ? 'on' : ''} onClick={() => setFn(f)}>{f}</button>)}
        </div>
      </div>
      <div class="ptable">
        {CELLS.map(({ el: e, r, c }) => {
          const o = (opts[e] || []).filter(show);
          const dots = [...new Set(o.map((x) => x.origin))];
          return (
            <button type="button" class={'pt' + (o.length ? '' : ' none') + (e === el ? ' on' : '') + (usedElements.has(e) ? ' used' : '')}
              style={{ gridRow: r, gridColumn: c }} disabled={!o.length} onClick={() => setEl(e)} title={o.length ? `${o.length} option(s)` : 'no pseudopotential available'}>
              {e}
              <span class="pt-dots">{dots.map((d) => <i class={`d-${d}`} />)}</span>
            </button>
          );
        })}
      </div>
      <div class="pt-legend">
        <span><i class="d-bundled" /> bundled LDA</span><span><i class="d-library" /> SSSP PBE (downloaded when used)</span><span><i class="d-uploaded" /> uploaded</span>
        <span class="pt-used-key">green frame = used by this input</span>
      </div>

      {el && (
        <div class="pp-detail">
          <h4>{el}</h4>
          {(opts[el] || []).filter(show).map((o) => (
            <div class="pp-opt">
              <div class="pp-opt-main">
                <code>{o.file}</code>
                <span class="pp-tags">
                  {o.functional && <b>{o.functional}</b>}{o.type && <b>{o.type}</b>}
                  {o.zValence != null && <span>Z<sub>val</sub> = {o.zValence}</span>}
                  {o.cutoffs && <span class={heavy(o.cutoffs) ? 'pp-heavy' : ''} title={heavy(o.cutoffs) ? 'High cutoffs: calculations will be slow in the browser' : 'recommended cutoffs'}>
                    {o.cutoffs.wfc} / {o.cutoffs.rho} Ry{heavy(o.cutoffs) ? ' ⚠' : ''}</span>}
                  {o.size && <span>{kb(o.size)}</span>}
                </span>
              </div>
              <div class="pp-opt-src">
                {o.set}
                {o.src && <> · {o.src.name}{o.family ? ` (${o.family})` : ''} · <a href={o.src.license_url} target="_blank" rel="noreferrer">{o.src.license}</a> · {o.src.reference}</>}
                {o.note && <> · {o.note}</>}
              </div>
              <div class="pp-opt-actions">
                <button class="ghost small" disabled={!speciesElements.has(el)}
                  title={speciesElements.has(el) ? 'Replace the file for this element in ATOMIC_SPECIES' : 'Add the species to ATOMIC_SPECIES first'}
                  onClick={() => onInput(setSpeciesFile(input, el, o.file, elementOf))}>Use in input</button>
                {o.origin === 'library' && <a class="ghost small" href={o.url} download>Download</a>}
              </div>
            </div>
          ))}
        </div>
      )}

      <label class="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}>
        <input type="file" multiple accept=".upf,.UPF" onChange={(e) => onFiles(e.currentTarget.files)} />
        <span>Drop your own <code>.UPF</code> files here or click to add them</span>
        <small>they stay in this browser tab</small>
      </label>

      {lib && (
        <div class="pp-credits">
          {lib.sets.map((s) => (
            <p>
              <b>{s.title}</b>: {s.citation}, <a href={`https://doi.org/${s.citation_doi}`} target="_blank" rel="noreferrer">doi:{s.citation_doi}</a>;
              data set <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer">doi:{s.doi}</a>.
              Files are redistributed unmodified; each carries its own licence (shown per file above,
              full terms in <a href={s.license_file} target="_blank" rel="noreferrer">LICENSE.txt</a>).
            </p>
          ))}
          <p>Bundled LDA files: Quantum ESPRESSO pseudopotential library.</p>
        </div>
      )}
    </div>
  );
}
