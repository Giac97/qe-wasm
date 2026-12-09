import { useState } from 'preact/hooks';
import { PROTOTYPES, EXTRA_MOLECULES, VIZ } from './builder.js';
import { MOLECULES } from '../systems/index.js';
import { importStructure } from './importers.js';
import { estimate } from './cost.js';

const TASKS = [
  { id: 'scf', label: 'SCF energy', help: 'Ground-state energy, forces and stress for the structure as built' },
  { id: 'relax', label: 'Relax atoms', help: 'Move the atoms until the forces vanish (BFGS)' },
  { id: 'vc-relax', label: 'Relax atoms + cell', help: 'Also optimise the lattice vectors until the stress vanishes', crystal: true },
  { id: 'bands', label: 'Bands + DOS', help: 'SCF, then density of states on a dense grid and bands along a high-symmetry path', crystal: true },
  { id: 'eos', label: 'Equation of state', help: '7 lattice constants within ±4%, Birch–Murnaghan fit', crystal: true },
  { id: 'ir', label: 'IR spectrum', help: 'Relax, then displace the atoms by ±0.02 Å: vibrations and their infrared intensities (Makov–Payne dipoles)', molecule: true },
];
const ACCURACY = [
  { id: 'fast', label: 'Fast', help: 'cutoffs 25% below the recommended values, coarse k-grid (0.5 Å⁻¹)' },
  { id: 'normal', label: 'Normal', help: 'recommended cutoffs, k-spacing 0.35 Å⁻¹' },
  { id: 'accurate', label: 'Accurate', help: 'cutoffs 25% above the recommended values, k-spacing 0.25 Å⁻¹' },
];
const MOLS = { ...Object.fromEntries(Object.entries(MOLECULES).map(([k, m]) => [k, m])), ...EXTRA_MOLECULES };

function Seg({ options, value, onChange, disabled }) {
  return (
    <div class="segmented">
      {options.map((o) => (
        <button type="button" class={o.id === value ? 'on' : ''} disabled={disabled || o.disabled} title={o.help} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

function Section({ title, children, aside }) {
  return (
    <section class="gb-section">
      <div class="gb-head"><h4>{title}</h4>{aside}</div>
      {children}
    </section>
  );
}

export function GuidedBuilder({ state, set, cat, gen, disabled }) {
  const [importError, setImportError] = useState(null);
  const proto = PROTOTYPES.find((p) => p.id === state.proto);
  const available = Object.keys(cat[state.functional]).sort();
  const crystal = state.source !== 'molecule' && !(state.source === 'import' && !state.imported?.periodic);
  const est = gen.input ? estimate(gen) : null;
  const doImport = async (file, text) => {
    try {
      const s = importStructure(text ?? await file.text(), file?.name || '');
      set({ source: 'import', imported: s, a: null });
      setImportError(null);
    } catch (e) { setImportError(e.message); }
  };

  return (
    <div class="guided">
      <Section title="1 · Structure" aside={<Seg value={state.source} disabled={disabled} onChange={(source) => set({ source })}
        options={[{ id: 'crystal', label: 'Crystal' }, { id: 'molecule', label: 'Molecule' }, { id: 'import', label: 'Import file' }]} />}>
        {state.source === 'crystal' && (
          <>
            <div class="gb-protos">
              {PROTOTYPES.map((p) => (
                <button type="button" disabled={disabled} class={'gb-proto' + (p.id === state.proto ? ' on' : '')}
                  onClick={() => set({ proto: p.id, species: p.example.filter((e) => cat[state.functional][e]).length === p.example.length ? p.example : p.slots.map((_, i) => state.species[i] || state.species[0]), a: null, ca: null, u: null })}>
                  <b>{p.name}</b><small>{p.group} · {p.slots.join('')}</small>
                </button>
              ))}
            </div>
            <div class="gb-row">
              {proto.slots.map((slot, i) => (
                <label class="gb-field"><span>{proto.slots.length > 1 ? `Site ${slot}` : 'Element'}</span>
                  <select disabled={disabled} value={state.species[i] || ''} onChange={(e) => { const sp = [...state.species]; sp[i] = e.currentTarget.value; set({ species: sp, a: null }); }}>
                    {!available.includes(state.species[i]) && <option value={state.species[i]}>{state.species[i]} (no {state.functional})</option>}
                    {available.map((el) => <option value={el}>{el}</option>)}
                  </select>
                </label>
              ))}
              <label class="gb-field"><span>a (Å)</span>
                <input type="number" step="0.01" min="1" disabled={disabled} placeholder={gen.meta?.a?.toFixed(3)} value={state.a ?? ''}
                  onChange={(e) => set({ a: e.currentTarget.value ? +e.currentTarget.value : null })} />
              </label>
              {proto.params?.ca != null && (
                <label class="gb-field"><span>c/a</span>
                  <input type="number" step="0.01" disabled={disabled} value={state.ca ?? proto.params.ca} onChange={(e) => set({ ca: +e.currentTarget.value })} />
                </label>
              )}
              {proto.params?.u != null && (
                <label class="gb-field"><span>u</span>
                  <input type="number" step="0.005" disabled={disabled} value={state.u ?? proto.params.u} onChange={(e) => set({ u: +e.currentTarget.value })} />
                </label>
              )}
            </div>
            {gen.meta?.aNote && <div class="gb-note">Lattice constant {gen.meta.a?.toFixed(3)} Å: {gen.meta.aNote}.</div>}
            <div class="gb-row">
              <label class="gb-field"><span>Supercell</span>
                <span class="gb-triple">
                  {[0, 1, 2].map((i) => (
                    <input type="number" min="1" max="4" disabled={disabled} value={state.supercell[i]} aria-label={`Supercell: repeats along ${'abc'[i]}`}
                      onChange={(e) => { const sc = [...state.supercell]; sc[i] = Math.max(1, Math.min(4, +e.currentTarget.value || 1)); set({ supercell: sc }); }} />
                  ))}
                </span>
              </label>
              <label class="gb-check"><input type="checkbox" disabled={disabled} checked={state.rattle} onChange={(e) => set({ rattle: e.currentTarget.checked })} />
                rattle atoms (±0.05 Å) — breaks symmetry, makes relaxations interesting</label>
            </div>
          </>
        )}
        {state.source === 'molecule' && (
          <>
            <div class="gb-protos">
              {Object.entries(MOLS).map(([id, m]) => (
                <button type="button" disabled={disabled} class={'gb-proto' + (id === state.molecule ? ' on' : '')} onClick={() => set({ molecule: id, start: 0, magnetism: !!m.magnetic })}>
                  <b>{m.formula}</b><small>{m.name}</small>
                </button>
              ))}
            </div>
            {MOLS[state.molecule]?.starts && (
              <label class="gb-field"><span>Starting geometry</span>
                <select disabled={disabled} value={state.start} onChange={(e) => set({ start: +e.currentTarget.value })}>
                  {Object.keys(MOLS[state.molecule].starts).map((n, i) => <option value={i}>{n}</option>)}
                </select>
              </label>
            )}
            <div class="gb-note">Molecules sit in a cubic box with ≥ 6 Å of vacuum; Γ point only; Martyna–Tuckerman correction.</div>
          </>
        )}
        {state.source === 'import' && (
          <>
            <label class="drop">
              <input type="file" accept=".xyz,.cif,.vasp,POSCAR,CONTCAR,*" disabled={disabled} onChange={(e) => e.currentTarget.files[0] && doImport(e.currentTarget.files[0])} />
              <span>Choose an <code>.xyz</code>, <code>.cif</code> or POSCAR/CONTCAR file</span>
              <small>CIF: fractional coordinates; symmetry operations are expanded</small>
            </label>
            <textarea class="gb-paste" placeholder="…or paste the file contents here" disabled={disabled}
              onChange={(e) => e.currentTarget.value.trim() && doImport(null, e.currentTarget.value)} />
            {importError && <div class="gb-error">{importError}</div>}
            {state.imported && (
              <div class="gb-note">
                Imported <b>{state.imported.name}</b>: {state.imported.atoms.length} atoms
                ({Object.entries(state.imported.atoms.reduce((m, a) => ({ ...m, [a.s]: (m[a.s] || 0) + 1 }), {})).map(([s, n]) => `${s}${n > 1 ? n : ''}`).join(' ')}),
                {state.imported.periodic ? ' periodic cell' : ' molecule'}.
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="2 · Task">
        <Seg value={gen.task} disabled={disabled} onChange={(task) => set({ task })}
          options={TASKS.map((t) => ({ ...t, disabled: (t.crystal && !crystal) || (t.molecule && crystal) }))} />
        <div class="gb-note">{TASKS.find((t) => t.id === gen.task)?.help}</div>
      </Section>

      <Section title="3 · Electrons">
        <div class="gb-row">
          <Seg value={state.electrons} disabled={disabled || !crystal} onChange={(electrons) => set({ electrons })}
            options={[{ id: 'auto', label: `Auto (${gen.meta ? (gen.meta.metal ? 'metal' : 'insulator') : '…'})` }, { id: 'insulator', label: 'Insulator' }, { id: 'metal', label: 'Metal' }]} />
          <label class="gb-check"><input type="checkbox" disabled={disabled} checked={state.magnetism} onChange={(e) => set({ magnetism: e.currentTarget.checked })} /> spin-polarised (magnetic)</label>
        </div>
        {gen.meta?.metal && (
          <div class="gb-row">
            <label class="gb-field"><span>Smearing</span>
              <select disabled={disabled} value={state.smearing} onChange={(e) => set({ smearing: e.currentTarget.value })}>
                {['mv', 'gaussian', 'fd', 'mp'].map((s) => <option>{s}</option>)}
              </select>
            </label>
            <label class="gb-field"><span>Width (Ry)</span>
              <input type="number" step="0.005" min="0.001" disabled={disabled} value={state.degauss} onChange={(e) => set({ degauss: +e.currentTarget.value })} />
            </label>
          </div>
        )}
      </Section>

      <Section title="4 · Accuracy & pseudopotentials">
        <div class="gb-row">
          <Seg value={state.accuracy} disabled={disabled} onChange={(accuracy) => set({ accuracy })} options={ACCURACY} />
          <Seg value={state.functional} disabled={disabled} onChange={(functional) => set({ functional })}
            options={[{ id: 'LDA', label: `LDA (${Object.keys(cat.LDA).length} el.)`, help: 'bundled, fast, few elements' },
              { id: 'PBE', label: `PBE (${Object.keys(cat.PBE).length} el.)`, help: 'SSSP 1.3 efficiency: accurate, often high cutoffs', disabled: !Object.keys(cat.PBE).length }]} />
        </div>
        {gen.meta && (
          <div class="gb-note">
            ecutwfc {gen.meta.wfc} Ry, ecutrho {gen.meta.rho} Ry · {gen.meta.kpts ? `k-grid ${gen.meta.kpts.join('×')}` : 'Γ only'} · {gen.meta.nelec} electrons
          </div>
        )}
      </Section>

      <Section title="5 · Visualise (pp.x)">
        {(() => {
          const ok = ['scf', 'relax', 'vc-relax'].includes(gen.task);
          const nocc = gen.meta?.nocc;
          return (
            <>
              <Seg value={ok ? state.viz : 'off'} disabled={disabled || !ok} onChange={(viz) => set({ viz })}
                options={[{ id: 'off', label: 'Off' }, ...Object.entries(VIZ).map(([id, v]) => ({ id, label: v.label, help: v.help, disabled: v.magnetic && !state.magnetism }))]} />
              {ok && state.viz === 'orbital' && nocc != null && (
                <div class="gb-row">
                  <label class="gb-field"><span>band</span>
                    <input type="number" min="1" max={nocc + 8} disabled={disabled} value={gen.meta.vizBand} onChange={(e) => set({ vizBand: +e.currentTarget.value })} />
                  </label>
                  <button type="button" class="ghost small" disabled={disabled} onClick={() => set({ vizBand: nocc })}>highest occupied ({nocc})</button>
                  <button type="button" class="ghost small" disabled={disabled} onClick={() => set({ vizBand: nocc + 1 })}>lowest empty ({nocc + 1})</button>
                </div>
              )}
              <div class="gb-note">{!ok ? 'Available after an SCF or a relaxation.' : state.viz === 'off'
                ? 'After the run, pp.x can write the density, one orbital or the spin density on the FFT grid, shown as a 3D surface and a cut through the cell.'
                : VIZ[state.viz]?.help + (state.viz === 'orbital' ? ' (Γ for molecules; for crystals the first k-point of the grid)' : '')}</div>
            </>
          );
        })()}
      </Section>

      <details class="gb-adv">
        <summary>Advanced</summary>
        <div class="gb-row">
          <label class="gb-field"><span>conv_thr</span>
            <select disabled={disabled} value={state.conv} onChange={(e) => set({ conv: +e.currentTarget.value })}>
              {[1e-6, 1e-7, 1e-8, 1e-9, 1e-10].map((c) => <option value={c}>{c.toExponential(0)}</option>)}
            </select>
          </label>
          <label class="gb-field"><span>mixing β</span>
            <input type="number" step="0.1" min="0.1" max="1" disabled={disabled} value={state.beta} onChange={(e) => set({ beta: +e.currentTarget.value })} />
          </label>
          <label class="gb-field"><span>nbnd</span>
            <input type="number" min="1" disabled={disabled} placeholder="auto" value={state.nbnd ?? ''} onChange={(e) => set({ nbnd: e.currentTarget.value ? +e.currentTarget.value : null })} />
          </label>
        </div>
      </details>

      <div class={'gb-summary ' + (gen.errors.length ? 'red' : est?.level || '')}>
        {gen.errors.map((e) => <div class="gb-error">✕ {e}</div>)}
        {gen.warnings.map((w) => <div class="gb-warn">⚠ {w}</div>)}
        {est && (
          <div class="gb-cost">
            <span class="gb-light" />
            <span><b>≈ {est.label}</b> <span class="gb-range" title="the estimate is typically within a factor of 2">({est.range})</span> · {est.memLabel} · {est.nks} k-point{est.nks > 1 ? 's' : ''} × {est.npw.toLocaleString()} plane waves × {est.nbnd} bands{est.steps > 1 ? ` · ${est.steps} runs` : ''}</span>
          </div>
        )}
        {est?.level === 'red' && <div class="gb-warn">This is too heavy for a browser: lower the accuracy, use LDA, or shrink the supercell.</div>}
      </div>
    </div>
  );
}
