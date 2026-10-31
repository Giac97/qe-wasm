import { useState } from 'preact/hooks';
import { Editor } from './Editor.jsx';
import { PROGRAMS } from '../qe/workflow.js';

/**
 * Editor for a multi-step workflow: one tab per pw.x input (scf → nscf → bands …).
 * steps: [{label, input, program?, generated?}]; onChange(steps) receives the edited list (omit it for read-only).
 * canEditStructure: add / remove / rename steps and choose the program of each (Expert mode).
 */
export function StepEditor({ steps, onChange, canEditStructure = false, note }) {
  const [active, setActive] = useState(0);
  const i = Math.min(active, steps.length - 1);
  const readOnly = !onChange;
  const update = (patch) => onChange(steps.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const add = () => {
    const last = steps[steps.length - 1];
    onChange([...steps, { label: `step ${steps.length + 1}`, input: last.input.replace(/^! Plane-Wave Lab builder.*\n/, '') }]);
    setActive(steps.length);
  };
  const remove = () => { onChange(steps.filter((_, k) => k !== i)); setActive(Math.max(0, i - 1)); };
  const rename = () => {
    const label = prompt('Name of this step', steps[i].label);
    if (label && label.trim()) update({ label: label.trim().replace(/=+/g, '') });
  };
  return (
    <div class="step-editor">
      {(steps.length > 1 || canEditStructure) && (
        <div class="step-tabs" role="tablist">
          {steps.map((s, k) => (
            <button class={'step-tab' + (k === i ? ' on' : '') + (s.edited ? ' edited' : '')} onClick={() => setActive(k)} role="tab" aria-selected={k === i}
              title={s.edited ? 'edited by you' : s.generated ? 'generated from the first input' : ''}>
              <b>{k + 1}</b> {s.label}{s.program && s.program !== 'pw' ? <span class="step-prog"> {s.program}.x</span> : ''}{s.edited ? ' •' : ''}
            </button>
          ))}
          {canEditStructure && (
            <span class="step-actions">
              <button class="ghost small" onClick={add} title="Add a step that runs after the others, sharing outdir">+ step</button>
              <button class="ghost small" onClick={rename} title="Rename this step">rename</button>
              <select class="step-program" value={steps[i].program || 'pw'} title="Program that runs this step"
                onChange={(e) => update({ program: e.currentTarget.value === 'pw' ? undefined : e.currentTarget.value })}>
                {PROGRAMS.map((p) => <option value={p}>{p}.x</option>)}
              </select>
              {steps.length > 1 && <button class="ghost small" onClick={remove} title="Remove this step">remove</button>}
            </span>
          )}
        </div>
      )}
      {(note || steps.length > 1) && (
        <div class="step-note">
          {note}{note && steps.length > 1 ? ' ' : ''}
          {steps.length > 1 && 'Steps run in order in fresh program instances; the files in outdir (charge density, wavefunctions) are passed from one to the next.'}
        </div>
      )}
      {/* switching tabs replaces the editor's text programmatically: only real changes count as edits */}
      <Editor value={steps[i].input} readOnly={readOnly} onChange={readOnly ? undefined : (t) => t !== steps[i].input && update({ input: t, edited: true })} />
    </div>
  );
}
