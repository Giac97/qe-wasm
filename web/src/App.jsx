/* global __CORE_VERSION__ */
import { useEffect, useMemo, useRef, useState, useCallback } from 'preact/hooks';
import { engine, loadPseudo, pseudoSource } from './engine/engine.js';
import { calculationZip, programOf } from './engine/bundle.js';
import { PseudoPanel } from './components/PseudoPanel.jsx';
import { SandboxPanel } from './sandbox/SandboxPanel.jsx';
import { newRun, feed } from './qe/parse.js';
import { structureFromInput, structuresFromRun, namelistValue } from './qe/structure.js';
import { BOHR_ANG } from './qe/parse.js';
import { BZView } from './components/BZView.jsx';
import { lessons, GROUPS, groupOf } from './lessons/index.js';
import { Editor } from './components/Editor.jsx';
import { StepEditor } from './components/StepEditor.jsx';
import { StoragePanel } from './components/StoragePanel.jsx';
import { StructureView, effectiveRepeat } from './components/StructureView.jsx';
import { Plot, axis, palette, logValues, logSplits } from './components/Plot.jsx';
import { Tiles, runTiles } from './lessons/common.jsx';
import { getSystem } from './systems/index.js';
import { Icon } from './components/Icon.jsx';
import { useTheme } from './theme.js';
import { Landing } from './landing/Landing.jsx';
import { SOURCE_URL, canReport, issueUrl } from './report.js';
import { errorHint } from './qe/input.js';
import TIMINGS from './lessons/timings.json';

// how long a Run takes: this browser's last time for the slot, else the time measured by the e2e tests
const TIMES = 'pwlab.times';
const lastTimes = () => { try { return JSON.parse(localStorage.getItem(TIMES) || '{}'); } catch { return {}; } };

// Lessons with `systems` keep separate state per system; the state key ("slot") is "lesson/system".
// Where the corresponding source is published (GPL): set VITE_SOURCE_URL when building for deployment (see report.js).
const isHome = () => !location.hash.slice(1);
const LAST = 'pwlab.last';   // the last lesson slot visited, for "Continue" on the start page

const controlsOf = (l, sys) => (typeof l.controls === 'function' ? l.controls(sys) : l.controls);
const defaults = (l, sys) => Object.fromEntries(controlsOf(l, sys).map((c) => [c.id, c.value]));
const slotOf = (l, sysId) => (l.systems ? `${l.id}/${sysId}` : l.id);

/**
 * Unknown addresses are corrected in place (no new history entry): an unknown lesson goes to the start page, an
 * unknown system to the lesson's default one.
 */
export function normalizeHash() {
  const [id, sys] = location.hash.slice(1).split('/');
  if (!id) return;
  const l = lessons.find((x) => x.id === id);
  const to = !l ? '' : sys !== undefined && !l.systems?.includes(sys) ? '#' + id : null;
  if (to !== null) history.replaceState(null, '', location.pathname + location.search + to);
}

function parseHash() {
  const [id, sys] = location.hash.slice(1).split('/');
  const idx = Math.max(0, lessons.findIndex((l) => l.id === id));
  return { idx, sys: lessons[idx].systems?.includes(sys) ? sys : null };
}

function useEngine() {
  const [s, set] = useState(engine.state);
  useEffect(() => engine.subscribe(set), []);
  return s;
}

/* ------------------------------------------------------------------ sidebar */

/* ------------------------------------------------------------- folding */

// open/closed state of foldable sections and result cards, per lesson, kept for the session
const folds = new Map();

/** A collapsible section of the left panel. */
function Fold({ id, title, open = false, cls = '', children }) {
  const [isOpen, setOpen] = useState(folds.get(id) ?? open);
  useEffect(() => setOpen(folds.get(id) ?? open), [id]);
  return (
    <section class={'fold ' + cls + (isOpen ? ' open' : '')}>
      <button class="fold-head" aria-expanded={isOpen} onClick={() => { folds.set(id, !isOpen); setOpen(!isOpen); }}>
        <Icon name="chev" size={14} class="chev" /> {title}
      </button>
      {isOpen && <div class="fold-body">{children}</div>}
    </section>
  );
}

/**
 * Result cards fold when their title is clicked. Lessons write cards as plain markup, so this works on the DOM:
 * a click on `.card-head h3` toggles the card, and after every render the remembered state is re-applied by title.
 */
function useFoldableCards(ref, lessonId, version) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const key = (card) => `${lessonId}:card:${card.querySelector('.card-head h3')?.textContent}`;
    el.querySelectorAll('.card').forEach((card) => card.classList.toggle('folded', !!folds.get(key(card))));
    const onClick = (ev) => {
      const h = ev.target.closest('.card-head h3');
      if (!h || !el.contains(h)) return;
      const card = h.closest('.card');
      const now = !card.classList.contains('folded');
      folds.set(key(card), now);
      card.classList.toggle('folded', now);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  });
}

/** Sidebar number of a lesson; the sandbox and tools get a symbol instead. */
const badge = (l, i) => (l.sandbox ? <Icon name="infinity" size={14} /> : l.tool ? <Icon name="tool" size={12} /> : i + 1);

const THEME_LABEL = { auto: 'Theme: follows the system', light: 'Theme: light', dark: 'Theme: dark' };

function Sidebar({ current, onPick, done, engineState, version, themePref, cycleTheme, report }) {
  const [menuOpen, setMenuOpen] = useState(false);   // phones: the course list is a drop-down
  // the drop-down closes on Escape and when the page changes (a lesson picked, or the browser's Back)
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const key = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', key);
    window.addEventListener('hashchange', close);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('hashchange', close); };
  }, [menuOpen]);
  const cur = lessons[current];
  const pickAndClose = (i) => { onPick(i); setMenuOpen(false); };
  // collapsed groups, remembered across visits (best effort: storage may be unavailable)
  const [collapsed, setCollapsed] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('pwlab.sidebar.collapsed') || '[]')); } catch { return new Set(); }
  });
  const toggleGroup = (title) => setCollapsed((c) => {
    const n = new Set(c);
    n.has(title) ? n.delete(title) : n.add(title);
    try { localStorage.setItem('pwlab.sidebar.collapsed', JSON.stringify([...n])); } catch { /* private mode */ }
    return n;
  });
  return (
    <aside class={'sidebar' + (menuOpen ? ' menu-open' : '')}>
      <div class="brand">
        <a class="brand-home" href="#" title="Start page">
          <div class="logo" aria-hidden="true"><span /><span /><span /></div>
          <div>
            <div class="brand-name">Plane-Wave Lab</div>
            <div class="brand-sub">DFT in your browser</div>
          </div>
        </a>
        <button class="icon-btn theme-btn" onClick={cycleTheme} title={THEME_LABEL[themePref] + ' (click to change)'} aria-label={THEME_LABEL[themePref]}>
          <Icon name={themePref === 'auto' ? 'auto' : themePref === 'light' ? 'sun' : 'moon'} size={16} />
        </button>
      </div>
      <button class="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen}>
        <span class="lesson-num">{badge(cur, current)}</span>
        <span>{cur.title}</span>
        <Icon name="down" size={16} class="chev" />
      </button>
      <nav class="course" aria-label="Lessons">
        {GROUPS.map((g) => {
          const items = g.ids.map((id) => lessons.findIndex((l) => l.id === id));
          const nDone = g.ids.filter((id) => done[id]).length;
          const closed = collapsed.has(g.title);
          const multi = g.ids.length > 1;
          return (
            <section class={'group' + (closed ? ' closed' : '')}>
              <button class="group-head" onClick={() => toggleGroup(g.title)} aria-expanded={!closed} title={closed ? 'Show the lessons' : 'Hide the lessons'}>
                <Icon name="chev" size={12} class="chev" />
                <span class="group-title">{g.title}</span>
                {multi && <span class={'group-progress' + (nDone === g.ids.length ? ' complete' : '')}>{nDone}/{g.ids.length}</span>}
              </button>
              {multi && <div class="group-bar" aria-hidden="true"><i style={{ width: `${(100 * nDone) / g.ids.length}%` }} /></div>}
              {items.map((i) => {
                const l = lessons[i];
                const active = i === current;
                // a collapsed group still shows the lesson you are in
                if (closed && !active) return null;
                return (
                  <button class={'lesson' + (active ? ' active' : '')} onClick={() => pickAndClose(i)} title={l.short} aria-current={active ? 'page' : undefined}>
                    <span class={'lesson-num' + (done[l.id] ? ' done' : '')}>{badge(l, i)}</span>
                    <span class="lesson-text">
                      <span class="lesson-title">{l.title}</span>
                      {active && <span class="lesson-short">{l.short}</span>}
                    </span>
                    {done[l.id] && !active && <span class="lesson-check" aria-label="done"><Icon name="check" size={14} /></span>}
                  </button>
                );
              })}
            </section>
          );
        })}
      </nav>
      <div class="engine">
        <div class={'engine-dot ' + engineState.status} />
        <div>
          <div class="engine-title">pw.x · WebAssembly</div>
          <div class="engine-sub">
            {engineState.status === 'loading' && 'loading engine…'}
            {engineState.status === 'error' && 'engine failed to load'}
            {(engineState.status === 'ready' || engineState.status === 'running') &&
              `${engineState.size ? (engineState.size / 1048576).toFixed(1) + ' MB, ' : ''}compiled in ${(engineState.loadMs / 1000).toFixed(1)} s`}
          </div>
        </div>
      </div>
      <StoragePanel version={version} />
      <div class="credits">
        Built on <a href="https://www.quantum-espresso.org" target="_blank" rel="noreferrer">Quantum ESPRESSO</a>{' '}
        · runs locally, no server<br />
        Free software, <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noreferrer">GPL-3.0-or-later</a>
        {SOURCE_URL ? <> · <a href={SOURCE_URL} target="_blank" rel="noreferrer">source code</a></> : null}
        {canReport && <><br /><a href="#" onClick={(e) => { e.preventDefault(); report(); }}>Report a problem</a></>}
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------------- controls */

function SystemPicker({ lesson, current, onPick, disabled, done }) {
  if (!lesson.systems) return null;
  const sys = getSystem(current);
  const chip = (id, on, wasRun, pick) => {
    const s = getSystem(id);
    return (
      <button type="button" disabled={disabled} class={'chip' + (on ? ' on' : '') + (wasRun ? ' done' : '')}
        title={`${s.name}: ${s.blurb}`} onClick={pick}>
        <b>{s.formula}</b><small>{s.structure}</small>
      </button>
    );
  };
  if (lesson.pickers) {
    // one row per picker; a chip replaces that part of the composite id
    const parts = current.split('+');
    return (
      <div class="systems" data-systems={lesson.systems.join(',')}>
        {lesson.pickers.map((p, g) => (
          <>
            <div class="systems-head"><span class="control-label">{p.label}</span><span class="systems-blurb">{sys.parts[g].name} · {sys.parts[g].blurb}</span></div>
            <div class="system-chips">
              {p.systems.map((id) => chip(id, parts[g] === id,
                Object.entries(done).some(([k, v]) => v && k.split('+')[g] === id),
                () => onPick(parts.map((x, i) => (i === g ? id : x)).join('+'))))}
            </div>
          </>
        ))}
      </div>
    );
  }
  return (
    <div class="systems" data-systems={lesson.systems.join(',')}>
      <div class="systems-head"><span class="control-label">System</span><span class="systems-blurb">{sys.name} · {sys.blurb}</span></div>
      <div class="system-chips">
        {lesson.systems.map((id) => chip(id, id === current, done[id], () => onPick(id)))}
      </div>
    </div>
  );
}

const PIN_COLORS = ['--violet', '--green', '--pink'];
const MAX_PINS = 3;

/** Pin the current result so later runs are drawn on top of it. */
function PinBar({ lesson, pins, canPin, onPin, onRemove }) {
  if (!lesson.pin) return null;
  return (
    <div class="pinbar">
      <button class="ghost pin-btn" disabled={!canPin || pins.length >= MAX_PINS} onClick={onPin}
        title={pins.length >= MAX_PINS ? `At most ${MAX_PINS} pins: remove one first` : 'Keep this result and overlay it on the next runs'}>
        <Icon name="pin" size={14} /> Pin this result
      </button>
      {pins.map((p) => (
        <span class="pin" style={{ '--pin': `var(${p.color})` }}>
          <i />{p.label}<button class="pin-x" title="Remove pin" aria-label="Remove pin" onClick={() => onRemove(p.key)}><Icon name="x" size={13} /></button>
        </span>
      ))}
      {!pins.length && <span class="pin-hint">pinned results are overlaid as dashed curves</span>}
    </div>
  );
}

/** Results of every system already run in this lesson, side by side. */
function CompareTable({ lesson, data, current }) {
  if (!lesson.systems || !lesson.compare) return null;
  const rows = lesson.systems.filter((id) => data[`${lesson.id}/${id}`]?.done);
  if (rows.length < 1) return null;
  return (
    <div class="card">
      <div class="card-head"><h3>Compare systems</h3><span class="hint">every system you have run in this lesson</span></div>
      <div class="table-wrap"><table class="compare">
        <thead><tr><th>System</th>{lesson.compare.map((c) => <th title={c.help}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((id) => {
            const s = getSystem(id);
            return (
              <tr class={id === current ? 'current' : ''}>
                <td><b>{s.formula}</b> <small>{s.structure}</small></td>
                {lesson.compare.map((c) => <td>{c.get(data[`${lesson.id}/${id}`], s) ?? '—'}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

function Controls({ controls, values, onChange, disabled }) {
  if (!controls.length) return null;
  return (
    <div class="controls">
      {controls.map((c) => {
        const v = values[c.id];
        const shown = c.fmt ? c.fmt(v) : v;
        return (
          <label class="control">
            <span class="control-label">{c.label}</span>
            {c.type === 'select' ? (
              <div class="segmented">
                {c.options.map((o, i) => (
                  <button type="button" disabled={disabled} class={i === v ? 'on' : ''} onClick={() => onChange(c.id, i)}>{o}</button>
                ))}
              </div>
            ) : (
              <span class="control-row">
                <input type="range" style={{ '--fill': `${(100 * (v - c.min)) / (c.max - c.min || 1)}%` }} min={c.min} max={c.max} step={c.step} value={v} disabled={disabled}
                  onInput={(e) => onChange(c.id, +e.currentTarget.value)} />
                <span class="control-value">{shown}{c.unit && !c.fmt ? <small> {c.unit}</small> : null}</span>
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- console */

function Console({ lines, version, open, onToggle }) {
  const pre = useRef(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = pre.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [version, open]);
  const download = () => {
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'pw.out' });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section class={'console' + (open ? ' open' : '')}>
      <header onClick={onToggle}>
        <Icon name="chev" size={13} class="chev" /><Icon name="terminal" size={14} /> Program output
        <span class="console-count">{lines.length ? `${lines.length} lines` : ''}</span>
        {lines.length > 0 && <button class="ghost small" onClick={(e) => { e.stopPropagation(); download(); }}><Icon name="download" size={12} /> Download</button>}
      </header>
      {open && (
        <pre ref={pre} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 8; }}>
          {lines.length ? lines.slice(-6000).join('\n') : 'Output of pw.x will stream here.'}
        </pre>
      )}
    </section>
  );
}

/* ----------------------------------------------------------- convergence */

/**
 * The generic numbers of the last pw.x run (energy, forces, k-points, timing) and its SCF convergence, kept compact:
 * the lesson's own result follows right below the structure row.
 */
function RunCard({ run, scfRun, version, stale }) {
  const its = scfRun?.iterations.filter((i) => i.accuracy != null) || [];
  const [c1, c2] = palette();
  const data = useMemo(() => [its.map((_, i) => i + 1), its.map((i) => i.accuracy), its.map((i) => i.energy)], [version, scfRun]);
  const cycles = new Set(its.map((i) => i.cycle)).size;
  return (
    <div class={'card run-card' + (stale ? ' is-stale' : '')}>
      <div class="card-head">
        <h3>Last run</h3>
        <span class="hint">{its.length ? `SCF: ${its.length} iterations${cycles > 1 ? ` in ${cycles} cycles` : ''}` : 'live'}</span>
      </div>
      {run ? <Tiles items={runTiles(run)} mini /> : <div class="run-empty">Energy, forces and timing of the last pw.x run</div>}
      <Plot
        data={data}
        height={150}
        rebuildKey="conv"
        empty="SCF accuracy, iteration by iteration"
        options={() => ({
          legend: { show: false },
          scales: { x: { time: false }, y: { distr: 3 }, e: {} },
          axes: [axis('SCF iteration', { size: 32, incrs: [1, 2, 5, 10, 20, 50, 100] }), axis('accuracy (Ry)', { size: 58, values: logValues, stroke: c1, splits: logSplits }),
            axis('E (Ry)', { scale: 'e', side: 1, size: 72, grid: { show: false }, stroke: c2 })],
          series: [{ label: 'iteration' }, { label: 'est. accuracy', stroke: c1, width: 2, points: { size: 4, fill: c1 } },
            { label: 'total energy', scale: 'e', stroke: c2, width: 1.5, points: { show: false } }],
        })}
      />
    </div>
  );
}

/** Every QE run of the last Run, in order: done (with time), replayed from the cache, running, failed. */
function RunLog({ log, progress, running }) {
  const [open, setOpen] = useState(false);
  if (!log || log.length < 2 && !(running && progress?.n > 1)) return null;
  const total = log.reduce((t, s) => t + (s.secs || 0), 0);
  const of = running && progress?.n > log.length ? progress.n : null;
  // after the run: one line, the list on request
  if (!running && !open) {
    const failed = log.filter((s) => s.status === 'error').length, cached = log.filter((s) => s.status === 'cached').length;
    return (
      <div class="card run-log compact">
        <span class={failed ? 'bad' : 'ok'}><Icon name={failed ? 'x' : 'check'} size={15} /></span>
        <span>{log.length} QE runs · {total.toFixed(1)} s{cached ? ` · ${cached} replayed` : ''}{failed ? ` · ${failed} failed` : ''}</span>
        <button class="ghost small" onClick={() => setOpen(true)}>show runs</button>
      </div>
    );
  }
  return (
    <div class="card run-log">
      <div class="card-head"><h3>Runs</h3>
        <span class="hint">{log.filter((s) => s.status !== 'run').length}{of ? ` of ${of}` : ''} done · {total.toFixed(1)} s
          {!running && <button class="ghost small" onClick={() => setOpen(false)}>hide</button>}</span></div>
      <ol class="run-steps">
        {log.map((s) => (
          <li class={s.status} title={s.status === 'cached' ? 'replayed from the result cache' : s.status === 'error' ? 'failed' : ''}>
            <span class="mark">{s.status === 'done' ? <Icon name="check" size={12} /> : s.status === 'cached' ? <Icon name="replay" size={12} /> : s.status === 'error' ? <Icon name="x" size={12} /> : <span class="spinner" />}</span>
            {s.label}{s.secs != null && <small>{s.secs.toFixed(1)} s</small>}
          </li>
        ))}
        {of && <li class="pending">{of - log.length} more</li>}
      </ol>
    </div>
  );
}

/* --------------------------------------------------------------------- app */

export function App() {
  const engineState = useEngine();
  const [themePref, cycleTheme, theme] = useTheme();
  const [home, setHome] = useState(isHome);
  const [idx, setIdx] = useState(() => parseHash().idx);
  const lesson = lessons[idx];
  const [sysOf, setSysOf] = useState(() => {
    const h = parseHash();
    return Object.fromEntries(lessons.filter((l) => l.systems).map((l) => [l.id, l === lessons[h.idx] && h.sys ? h.sys : l.systems[0]]));
  });
  const sysId = lesson.systems ? sysOf[lesson.id] : null;
  const system = getSystem(sysId);
  const slot = slotOf(lesson, sysId);
  const controls = controlsOf(lesson, system);
  // per-slot state, created lazily from the lesson defaults
  const [values, setValues] = useState({});
  const [inputs, setInputs] = useState({});
  const [data, setData] = useState({});
  const [pins, setPins] = useState({});   // lessonId -> [{key, label, color, systemId, data}]
  const [overrides, setOverrides] = useState({});   // slot -> {step label: edited input} for lessons with several steps
  const [done, setDone] = useState({});
  const [tab, setTab] = useState('guide');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [errorHidden, setErrorHidden] = useState(false);
  const [cacheNote, setCacheNote] = useState(null);   // after a run that came (partly) from the result cache
  const [runsFinished, setRunsFinished] = useState(0);   // refreshes the cache statistics in the sidebar
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [frame, setFrame] = useState(null);
  const [repeat, setRepeat] = useState(true);
  const [view3d, setView3d] = useState('structure');
  const [playing, setPlaying] = useState(false);
  const [pseudoVersion, setPseudoVersion] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [version, setVersion] = useState(0);

  const live = useRef({ run: null, lines: [] });
  const lastRun = useRef({});
  const rightRef = useRef(null);
  useFoldableCards(rightRef, lesson.id, version);
  const raf = useRef(0);
  const bump = () => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; setVersion((v) => v + 1); }); };

  const v = values[slot] ?? defaults(lesson, system);
  const input = inputs[slot] ?? lesson.template(v, system);
  const ld = data[slot] || {};

  useEffect(() => {
    const on = () => {
      normalizeHash();
      setHome(isHome());
      const h = parseHash();
      setIdx(h.idx);
      if (h.sys) setSysOf((m) => ({ ...m, [lessons[h.idx].id]: h.sys }));
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => { setFrame(null); setError(null); setCacheNote(null); }, [slot]);
  useEffect(() => setErrorHidden(false), [error]);
  useEffect(() => { if (!home) try { localStorage.setItem(LAST, slot); } catch { /* private mode */ } }, [slot, home]);
  useEffect(() => { setTab(lesson.sandbox ? 'build' : lesson.tool ? 'recipe' : 'guide'); setView3d(lesson.view3d || 'structure'); }, [idx]);

  useEffect(() => {
    if (!running) return;
    const t0 = performance.now();
    const id = setInterval(() => setElapsed((performance.now() - t0) / 1000), 100);
    return () => clearInterval(id);
  }, [running]);

  const pick = (i) => {
    if (running) return;
    const l = lessons[i];
    location.hash = l.systems ? `${l.id}/${sysOf[l.id]}` : l.id;
  };
  const pickSystem = (id) => { if (!running) location.hash = `${lesson.id}/${id}`; };

  const changeControl = (id, val) => {
    const nv = { ...v, [id]: val };
    setValues({ ...values, [slot]: nv });
    setInputs({ ...inputs, [slot]: lesson.template(nv, system) });
    setOverrides((o) => ({ ...o, [slot]: {} }));
  };

  const run = useCallback(async () => {
    if (running) return;
    const L = lesson, S = slot;
    setRunning(true);
    setError(null);
    setCacheNote(null);
    const replays = { n: 0, of: 0 };
    const tRun = performance.now();
    const executed = [];   // every step that ran, with its output: for "Download .zip"
    const log = [];        // what the Runs card shows: {label, status: run | done | cached | error, secs}
    lastRun.current[S + ':log'] = log;
    setProgress(null);
    setFrame(null);
    setElapsed(0);
    setData((d) => ({ ...d, [S]: {} }));
    live.current = { run: null, lines: [] };
    lastRun.current[S + ':input'] = input;
    bump();
    // phones: the results are below the guide; follow the run there
    if (window.matchMedia?.('(max-width: 820px)').matches) setTimeout(() => rightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    const ctx = {
      values: v,
      input,
      system,
      // the input of a later step: the user's edit if there is one, else what the lesson generated
      stepInput: (label, generated) => overrides[S]?.[label] ?? generated,
      set: (patch) => setData((d) => ({ ...d, [S]: { ...(d[S] || {}), ...patch } })),
      progress: (i, n, label) => setProgress({ i, n, label }),
      run: async (steps) => {
        const runs = [];
        const stdout = steps.map(() => []);
        const results = await engine.run(steps, {
          onStep: (i, label) => {
            if (i > 0 && log[log.length - 1]?.status === 'run') log[log.length - 1].status = 'done';
            log.push({ label: label || steps[i].label, status: 'run', t0: performance.now() });
            runs[i] = newRun();
            runs[i].bandsCalc = /calculation\s*=\s*['"]bands['"]/i.test(steps[i].input);
            // post-processing steps (projwfc.x, pp.x) keep the last pw.x run as the one the tiles and charts describe
            if ((steps[i].program || 'pw') === 'pw') live.current.run = runs[i];
            else runs[i].stdout = [];   // other programs: keep the raw output for the lesson to read
            if (i === 0 || runs[i - 1]?.iterations.length) live.current.scfRun = runs[i - 1] || runs[i];
            live.current.lines.push(`━━━━━━━━━━━━━━━━━━━━  ${label}  ━━━━━━━━━━━━━━━━━━━━`);
            bump();
          },
          onLine: (line, i) => {
            live.current.lines.push(line);
            stdout[i]?.push(line);
            runs[i]?.stdout?.push(line);
            if (runs[i] && feed(runs[i], line)) {
              if (runs[i].iterations.length) live.current.scfRun = runs[i];
              // k-points for the Brillouin-zone view: latest uniform-grid run whose list was printed
              if (runs[i].klist?.length && !runs[i].bandsCalc) live.current.kRun = runs[i];
              bump();
            }
            else if (live.current.lines.length % 25 === 0) bump();
          },
        });
        bump();
        replays.of += 1;
        if (results.cached) replays.n += 1;
        // post-processing steps ({program: 'projwfc' | 'pp'}) also return the files they wrote
        results.forEach((r, i) => { if (runs[i]) Object.assign(runs[i], { xml: r.xml, outputs: r.outputs, binary: r.binary, program: steps[i].program || 'pw' }); });
        const base = log.length - results.length;
        results.forEach((r, i) => {
          const e = log[base + i];
          if (!e) return;
          e.status = r.error || r.exitCode !== 0 ? 'error' : results.cached ? 'cached' : 'done';
          e.secs = results.cached ? 0 : r.ms != null ? r.ms / 1000 : (performance.now() - e.t0) / 1000;
        });
        results.forEach((r, i) => executed.push({ label: steps[i].label, program: steps[i].program || 'pw', input: steps[i].input, stdout: stdout[i], xml: r.xml, outputs: r.outputs }));
        const bad = results.findIndex((r) => r.error || r.exitCode !== 0);
        if (bad >= 0) {
          const r = runs[bad];
          const msg = r?.errors.length ? r.errors.join('\n') : results[bad].error || `${steps[bad].program || 'pw'}.x exited with code ${results[bad].exitCode}`;
          throw new Error(msg);
        }
        return runs;
      },
    };
    try {
      await L.execute(ctx);
      if (replays.n) setCacheNote(replays.n === replays.of ? 'replayed from the result cache' : `${replays.n} of ${replays.of} runs replayed from the result cache`);
      setDone((d) => ({ ...d, [L.id]: true }));
      if (!replays.n) try { localStorage.setItem(TIMES, JSON.stringify({ ...lastTimes(), [S]: Math.round((performance.now() - tRun) / 1000) })); } catch { /* private mode */ }
      setData((d) => ({ ...d, [S]: { ...(d[S] || {}), done: true } }));
    } catch (e) {
      if (!e.cancelled) { setError(e.message); setConsoleOpen(true); }
      else setError('Stopped.');
    } finally {
      lastRun.current[S] = live.current.run;
      lastRun.current[S + ':scf'] = live.current.scfRun;
      lastRun.current[S + ':k'] = live.current.kRun;
      lastRun.current[S + ':steps'] = executed;
      for (const e of log) if (e.status === 'run') e.status = 'error';   // stopped or failed mid-step
      setRunning(false);
      setProgress(null);
      setRunsFinished((n) => n + 1);
      bump();
    }
  }, [running, lesson, slot, system, v, input, overrides]);

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); running ? engine.cancel() : !lesson.blocked?.(input) && run(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run, running, lesson, input]);

  // structure: relaxation trajectory if we have one, otherwise a preview of the input
  const shownRun = running ? live.current.run : (lastRun.current[slot] || null);
  // the convergence chart follows the latest step that actually iterated (a 'bands' step does not)
  const scfRun = running ? live.current.scfRun : (lastRun.current[slot + ':scf'] || shownRun);
  // lessons whose first input is not a pw.x input (ld1.x) name the crystal to show
  const preview = useMemo(() => structureFromInput(lesson.structureInput ? lesson.structureInput(v, system, input) : input), [input, lesson, v, system]);
  // Brillouin zone: cell in units of a, k-points from the last SCF run (2π/a)
  const runIsForInput = running || lastRun.current[slot + ':input'] === input;
  const stale = !!shownRun && !runIsForInput;
  // frames: an animation provided by the lesson (e.g. a vibrational mode), else the run's trajectory (relax, MD)
  const runTraj = useMemo(() => (lesson.structureFromRun && shownRun && runIsForInput ? structuresFromRun(shownRun, preview ? preview.periodic : true) : []), [shownRun, version, lesson, runIsForInput]);
  const traj = ld.frames?.length ? ld.frames : runTraj;
  const fi = traj.length > 1 ? Math.min(frame ?? traj.length - 1, traj.length - 1) : 0;
  const structure = traj.length ? traj[Math.min(fi, traj.length - 1)] : preview;
  const periodic = structure?.periodic;
  const bz = useMemo(() => {
    if (!periodic || !structure) return null;
    const A = namelistValue(input, 'A');
    const alat = scfRun?.alat ?? namelistValue(input, 'celldm(1)') ?? (A ? A / BOHR_ANG : null);
    if (!alat) return null;
    const a = alat * BOHR_ANG;
    return { cell: structure.cell.map((v) => v.map((x) => x / a)), ibrav: namelistValue(input, 'ibrav') ?? 0, ca: namelistValue(input, 'celldm(3)') ?? 1 };
  }, [structure, input, scfRun?.alat, periodic]);
  const showBz = view3d === 'bz' && bz;
  useEffect(() => {
    if (!playing || traj.length < 2) return;
    const id = setInterval(() => setFrame((f) => ((f ?? -1) + 1) % traj.length), ld.frames?.length ? 70 : 220);
    return () => clearInterval(id);
  }, [playing, traj.length, ld.frames]);
  useEffect(() => { if (ld.frames?.length) { setFrame(0); setPlaying(true); } }, [ld.frames]);
  const klist = (running ? live.current.kRun : lastRun.current[slot + ':k'])?.klist ?? scfRun?.klist;

  const blocked = useMemo(() => lesson.blocked?.(input) || null, [lesson, input]);
  // lessons that run several pw.x steps show them all in the Input tab
  const lessonSteps = useMemo(() => {
    if (!lesson.steps) return null;
    const ov = overrides[slot] || {};
    return lesson.steps(v, system, input).map((st, k) => (k === 0 ? { ...st, input }
      : { ...st, generated: true, input: ov[st.label] ?? st.input, edited: ov[st.label] != null }));
  }, [lesson, v, system, input, overrides, slot]);
  // "Download .zip": the steps of the last run if it ran this input, else the inputs as they stand
  const [zipping, setZipping] = useState(false);
  const downloadZip = async () => {
    const ran = !running && lastRun.current[slot + ':input'] === input ? lastRun.current[slot + ':steps'] : null;
    const steps = ran?.length ? ran
      : (lesson.downloadSteps?.(v, system, input) || lessonSteps || [{ label: lesson.id, input }]).map((s) => ({ label: s.label, program: s.program || programOf(s.input), input: s.input }));
    const note = ran?.length
      ? (error && error !== 'Stopped.' ? `The run stopped with an error: ${error.split('\n')[0]}` : error ? 'The run was stopped before it finished.' : null)
      : 'These are the inputs as they stand now. Lessons that sweep a parameter or move atoms write more inputs while they run: run the calculation in the app and download again to get every input with its output.';
    // lesson-specific files for a finished run (IR: the app's analysis, ir.py, a DFPT cross-check)
    const extra = ran?.length ? lesson.downloadExtras?.(ld, v, system, input) : null;
    setZipping(true);
    try {
      const blob = await calculationZip(steps, { title: `${lesson.title}${system ? ` · ${system.name}` : ''}`, link: location.href, note, extra,
        version: typeof __CORE_VERSION__ === 'string' ? __CORE_VERSION__ : null, load: loadPseudo, source: pseudoSource });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `pwlab-${slot.replace('/', '-')}.zip` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      setError(`Download failed: ${e.message}`);
    } finally {
      setZipping(false);
    }
  };
  const View = lesson.View;
  const Guide = lesson.Guide;
  const lessonPins = (pins[lesson.id] || []).map((p) => ({ ...p, system: getSystem(p.systemId) }));
  const pinNow = () => {
    const list = pins[lesson.id] || [];
    const color = PIN_COLORS.find((c) => !list.some((p) => p.color === c));
    const key = `${slot}#${Date.now()}`;
    setPins({ ...pins, [lesson.id]: [...list, { key, label: lesson.pin(ld, v, system), color, systemId: sysId, data: ld }] });
  };
  const unpin = (key) => setPins({ ...pins, [lesson.id]: (pins[lesson.id] || []).filter((p) => p.key !== key) });
  const sysDone = lesson.systems ? Object.fromEntries(lesson.systems.map((id) => [id, data[`${lesson.id}/${id}`]?.done])) : {};

  const report = () => window.open(issueUrl({ lesson, system: system?.name, error, input }), '_blank', 'noopener');
  if (home) {
    let last = null;
    try { last = localStorage.getItem(LAST); } catch { /* private mode */ }
    return <Landing engineState={engineState} themePref={themePref} cycleTheme={cycleTheme} last={last} />;
  }
  return (
    <div class="app">
      <button class="skip-link" onClick={() => document.getElementById('lesson-title')?.focus()}>Skip to the lesson</button>
      <Sidebar current={idx} onPick={pick} done={done} engineState={engineState} version={runsFinished} themePref={themePref} cycleTheme={cycleTheme} report={report} />
      <main class="main">
        <header class="topbar">
          <div>
            <div class="eyebrow">
              {lesson.sandbox ? 'Free play' : lesson.tool ? 'Tool' : `Lesson ${idx + 1} of ${lessons.filter((l) => !l.sandbox && !l.tool).length} · ${groupOf(lesson.id)?.title}`}
              <span class="lesson-nav">
                <button class="ghost small" disabled={idx === 0 || running} onClick={() => pick(idx - 1)} title={idx > 0 ? `Previous: ${lessons[idx - 1].title}` : ''} aria-label="Previous lesson"><Icon name="left" size={13} /></button>
                <button class="ghost small" disabled={idx === lessons.length - 1 || running} onClick={() => pick(idx + 1)} title={idx < lessons.length - 1 ? `Next: ${lessons[idx + 1].title}` : ''} aria-label="Next lesson"><Icon name="right" size={13} /></button>
              </span>
            </div>
            <h1 id="lesson-title" tabIndex={-1}>{lesson.title}{system && <span class="h1-system"> · {system.name}</span>}</h1>
          </div>
          <div class="run-area">
            {running && (
              <div class="status">
                <span class="spinner" />
                <span>{progress ? `${progress.label}  ·  ${progress.i + 1}/${progress.n}` : 'running pw.x'}</span>
                <span class="mono">{elapsed.toFixed(1)} s</span>
              </div>
            )}
            {!running && error && (error === 'Stopped.' || errorHidden) && <div class="status error" title={error}>{error.split('\n')[0]}</div>}
            {!running && !error && cacheNote && <div class="status cached" title="Same inputs, pseudopotentials and programs as an earlier run: its output was replayed. Switch the result cache off in the sidebar to recompute.">⟲ {cacheNote}</div>}
            {!running && !error && blocked && <div class="status warn" title={blocked}>{blocked}</div>}
            {!running && (() => {
              const mine = lastTimes()[slot], t = mine ?? TIMINGS[slot];
              return t >= 20 ? <span class="run-time" title={mine != null ? 'Your last run of this lesson and system took this long' : 'Time on the test machine; yours may differ'}>
                {mine != null ? 'last run' : 'about'} {t < 90 ? `${t} s` : `${Math.round(t / 60)} min`}</span> : null;
            })()}
            <button class="ghost small zip-btn" onClick={downloadZip} disabled={running || zipping || !/^\s*&\w/m.test(input)} aria-label="Download inputs, pseudopotentials and outputs as a .zip"
              title="Inputs, pseudopotentials (with licences), the outputs of the last run and run.sh for native QE, as a .zip">{zipping ? <span class="spinner" /> : <Icon name="download" size={13} />} .zip</button>
            {running
              ? <button class="btn stop" onClick={() => engine.cancel()}><Icon name="stop" size={14} /> Stop</button>
              : <button class={'btn run' + (stale ? ' changed' : '')} onClick={run} disabled={engineState.status === 'error' || !!blocked} title={blocked || ''}><Icon name="play" size={15} /> Run <kbd>Ctrl ↵</kbd></button>}
          </div>
        </header>
        {running && progress && <div class="progress"><div style={{ width: `${(100 * (progress.i + 0.5)) / progress.n}%` }} /></div>}
        {!running && error && error !== 'Stopped.' && !errorHidden && (
          <div class="error-banner" role="alert">
            <div class="error-text">
              <b>The run stopped with an error</b>
              <pre>{error}</pre>
              {errorHint(error) && <p class="error-hint">{errorHint(error)}</p>}
            </div>
            <div class="error-actions">
              <button class="ghost small" onClick={() => setConsoleOpen(true)}><Icon name="terminal" size={12} /> Program output</button>
              {canReport && <button class="ghost small" onClick={report}>Report</button>}
              <button class="icon-btn" onClick={() => setErrorHidden(true)} aria-label="Hide this message"><Icon name="x" size={14} /></button>
            </div>
          </div>
        )}

        <div class="workspace">
          <section class="left">
            {lesson.Panel ? (
              <lesson.Panel input={input} setInput={(t) => setInputs((m) => ({ ...m, [slot]: t }))} running={running} tab={tab} setTab={setTab}
                onRun={() => !blocked && run()} />
            ) : lesson.sandbox ? (
              <SandboxPanel input={input} setInput={(t) => setInputs((m) => ({ ...m, [slot]: t }))} running={running} tab={tab} setTab={setTab}
                pseudoVersion={pseudoVersion} onUpload={() => setPseudoVersion((x) => x + 1)} Guide={Guide} />
            ) : (<>
            <div class="tabs">
              <button class={tab === 'guide' ? 'on' : ''} onClick={() => setTab('guide')}>Guide</button>
              <button class={tab === 'input' ? 'on' : ''} onClick={() => setTab('input')}>Input</button>
              <button class={tab === 'pseudo' ? 'on' : ''} onClick={() => setTab('pseudo')}>Pseudopotentials</button>
            </div>
            {tab === 'guide' && (
              <div class="guide">
                <SystemPicker lesson={lesson} current={sysId} onPick={pickSystem} disabled={running} done={sysDone} />
                {system && (system.parts || [system]).map((s) => <div class="about"><b>{s.name}.</b> {s.about}</div>)}
                <Controls controls={controls} values={v} onChange={changeControl} disabled={running} />
                <Fold id={`${lesson.id}:background`} title="Background" open={!done[lesson.id]}>
                  <div class="prose"><Guide system={system} /></div>
                </Fold>
                {lesson.questions.length > 0 && (
                  <Fold id={`${lesson.id}:questions`} title={`Think about it · ${lesson.questions.length} questions`} cls="questions">
                    <ol>{lesson.questions.map((q) => <li>{q}</li>)}</ol>
                  </Fold>
                )}
              </div>
            )}
            {tab === 'input' && (
              <div class="input-tab">
                <div class="input-note">
                  {lesson.sandbox ? 'Write any pw.x input.' : 'Generated from the lesson controls — edit freely; moving a control regenerates it.'}
                  {!lesson.sandbox && <button class="ghost small" onClick={() => { setInputs({ ...inputs, [slot]: lesson.template(v, system) }); setOverrides((o) => ({ ...o, [slot]: {} })); }}>Reset</button>}
                </div>
                {lessonSteps
                  ? <StepEditor steps={lessonSteps} onChange={(st) => {
                      setInputs((m) => ({ ...m, [slot]: st[0].input }));
                      setOverrides((o) => ({ ...o, [slot]: Object.fromEntries(st.slice(1).filter((x) => x.edited).map((x) => [x.label, x.input])) }));
                    }} note="Later steps are generated from the first one; edit any of them." />
                  : <Editor value={input} onChange={(t) => setInputs((s) => ({ ...s, [slot]: t }))} />}
              </div>
            )}
            {tab === 'pseudo' && <PseudoPanel input={input} onInput={(t) => setInputs((m) => ({ ...m, [slot]: t }))} version={pseudoVersion} onUpload={() => setPseudoVersion((x) => x + 1)} />}
            </>)}
          </section>

          {/* charts read the theme colours when they are drawn: a theme change redraws the results */}
          <section class="right" ref={rightRef} key={theme}>
            {lesson.tool ? <View data={ld} values={v} version={version} input={input} /> : (<>
            <div class="row">
              <div class="card structure-card">
                <div class="card-head">
                  {bz ? (
                    <div class="view-toggle">
                      <button class={!showBz ? 'on' : ''} onClick={() => setView3d('structure')}>Structure</button>
                      <button class={showBz ? 'on' : ''} onClick={() => setView3d('bz')}>Brillouin zone</button>
                    </div>
                  ) : <h3>Structure</h3>}
                  <span class="hint">
                    {showBz
                      ? (klist == null ? 'after a run: k-points' : klist.length ? `${klist.length} k-points` : 'k list not printed (> 100)')
                      : structure ? `${structure.atoms.length} atom${structure.atoms.length > 1 ? 's' : ''}${periodic ? ' · cell' : ' · isolated'}` : ''}
                    {periodic && !showBz && <button class="ghost small" onClick={() => setRepeat(!repeat)}>{(repeat ? effectiveRepeat(structure, [2, 2, 2]) : [1, 1, 1]).join('×')}</button>}
                  </span>
                </div>
                {showBz
                  ? <BZView cell={bz.cell} ibrav={bz.ibrav} ca={bz.ca} klist={klist} path={ld.path} />
                  : <StructureView structure={structure} repeat={repeat ? [2, 2, 2] : [1, 1, 1]} density={ld.density || null} isoStart={ld.isoStart || 0.6} isoLabel={ld.isoLabel} />}
                {showBz && <div class="bz-legend"><span class="lg-hs" />high-symmetry points <span class="lg-k" />irreducible k (size ∝ weight){ld.path && <><span class="lg-path" />band path</>}</div>}
                {!showBz && traj.length > 1 && (
                  <div class="traj">
                    <button class="ghost play" onClick={() => setPlaying(!playing)} title={playing ? 'Pause' : 'Play the trajectory'}><Icon name={playing ? 'pause' : 'play'} size={12} /></button>
                    <span>{ld.frames?.length ? 'frame' : 'step'} {fi}/{traj.length - 1}</span>
                    <input type="range" min={0} max={traj.length - 1} value={fi} onInput={(e) => { setPlaying(false); setFrame(+e.currentTarget.value); }} />
                  </div>
                )}
              </div>
              <RunCard run={shownRun} scfRun={scfRun} version={version} stale={stale} />
            </div>
            {stale && <div class="stale">The results below come from an earlier run: the input has changed since. Press <b>Run</b> to update.</div>}
            <RunLog log={running ? lastRun.current[slot + ':log'] : runIsForInput ? lastRun.current[slot + ':log'] : null} progress={progress} running={running} />
            <div class={'lesson-results' + (stale ? ' is-stale' : '')}>
              <View data={ld} values={v} system={system} version={version} pins={lessonPins}
                update={(patch) => setData((d) => ({ ...d, [slot]: { ...(d[slot] || {}), ...patch } }))} />
            </div>
            <PinBar lesson={lesson} pins={lessonPins} canPin={!!ld.done && !running} onPin={pinNow} onRemove={unpin} />
            <CompareTable lesson={lesson} data={data} current={sysId} />
            </>)}
          </section>
        </div>
        <Console lines={live.current.lines} version={version} open={consoleOpen} onToggle={() => setConsoleOpen(!consoleOpen)} />
      </main>
    </div>
  );
}
