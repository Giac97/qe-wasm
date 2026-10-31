// Multi-step workflows in one text: steps are separated by marker comment lines
//   ! ==== step 2: nscf ====
// pw.x ignores lines starting with '!', so a single-step workflow is just a plain input. Comment lines before the
// first marker (e.g. the builder header) are kept with the first step. A step run by another program names it:
//   ! ==== step 3: PDOS [projwfc] ====

export const PROGRAMS = ['pw', 'projwfc', 'pp', 'ld1'];
const MARKER = new RegExp(`^! ==== step (\\d+): (.*?)(?: \\[(${PROGRAMS.join('|')})\\])? ====\\s*$`);
const isComment = (l) => !l.trim() || l.trim().startsWith('!');

/** [{label, input, program?}] from a workflow text (program only when it is not pw). */
export function splitSteps(text) {
  const lines = text.split('\n');
  const first = lines.findIndex((l) => MARKER.test(l));
  if (first < 0) return [{ label: 'pw.x', input: text }];
  const pre = lines.slice(0, first);
  if (!pre.every(isComment)) throw new Error('Text before the first "! ==== step" marker must be comments only.');
  const steps = [];
  for (let i = first; i < lines.length; i++) {
    const m = MARKER.exec(lines[i]);
    if (m) steps.push({ label: m[2], program: m[3], lines: [] });
    else steps[steps.length - 1].lines.push(lines[i]);
  }
  const header = pre.filter((l) => l.trim());
  return steps.map((s, i) => ({
    label: s.label, ...(s.program && s.program !== 'pw' ? { program: s.program } : {}),
    input: [...(i === 0 ? header : []), ...s.lines].join('\n').replace(/\n*$/, '\n'),
  }));
}

/** Workflow text from steps; `prefix` (comment lines) goes first. One step without a prefix stays a plain input. */
export function joinSteps(steps, prefix = '') {
  if (steps.length === 1 && !prefix && (steps[0].program || 'pw') === 'pw') return steps[0].input;
  const prog = (s) => (s.program && s.program !== 'pw' ? ` [${s.program}]` : '');
  return prefix + steps.map((s, i) => `! ==== step ${i + 1}: ${s.label}${prog(s)} ====\n${s.input.replace(/\n*$/, '\n')}`).join('');
}

export const isWorkflow = (text) => text.split('\n').some((l) => MARKER.test(l));
