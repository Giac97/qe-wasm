// Sidebar card: offline availability (service worker precache) and the result cache.
import { useEffect, useState } from 'preact/hooks';
import { cacheStats, cacheClear, cacheEnabled, setCacheEnabled } from '../engine/cache.js';

const mb = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);

const WANT_ALL = 'pwlab.offline';   // "all": the user asked to save everything; kept, so a new version is saved again

function useOffline() {
  const [st, setSt] = useState(() => ('serviceWorker' in navigator && import.meta.env.PROD ? { phase: 'pending' } : { phase: 'unsupported' }));
  useEffect(() => {
    if (st.phase === 'unsupported') return;
    let timer, alive = true;
    const want = () => { try { return localStorage.getItem(WANT_ALL) === 'all'; } catch { return false; } };
    const onMsg = (ev) => {
      if (!alive) return;
      if (ev.data?.type === 'saving') { setSt((s) => ({ ...s, phase: 'saving', done: ev.data.done, todo: ev.data.total })); return; }
      if (ev.data?.type !== 'status') return;
      const all = ev.data.cached >= ev.data.total;
      setSt({ phase: all ? 'all' : ev.data.core ? 'core' : 'pending', ...ev.data });
      if (!ev.data.core) timer = setTimeout(ask, 2000);
      else if (!all && want()) post('save-all');   // asked for earlier: a new version brings new files
    };
    const post = (type) => navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type }));
    const ask = () => post('status');
    navigator.serviceWorker.addEventListener('message', onMsg);
    ask();
    return () => { alive = false; clearTimeout(timer); navigator.serviceWorker.removeEventListener('message', onMsg); };
  }, []);
  const saveAll = () => {
    try { localStorage.setItem(WANT_ALL, 'all'); } catch { /* private mode */ }
    setSt((s) => ({ ...s, phase: 'saving', done: 0, todo: s.total - s.cached }));
    navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'save-all' }));
  };
  return [st, saveAll];
}

export function StoragePanel({ version }) {
  const [off, saveAll] = useOffline();
  const [stats, setStats] = useState(null);
  const [on, setOn] = useState(cacheEnabled());
  useEffect(() => { cacheStats().then(setStats); }, [version]);
  return (
    <div class="storage">
      <div class="storage-offline" title="The app and pw.x are stored on the first visit; other programs and pseudopotentials once you use them. Save everything for a classroom without network.">
        <span class={'storage-dot ' + (off.phase === 'all' || off.phase === 'core' ? 'ready' : off.phase)} />
        {off.phase === 'all' && 'Everything saved for offline'}
        {off.phase === 'core' && 'Works offline for what you have used'}
        {off.phase === 'saving' && `Saving for offline… ${off.done ?? 0}/${off.todo ?? '?'}`}
        {off.phase === 'pending' && 'Preparing offline use…'}
        {off.phase === 'unsupported' && 'Offline use: not in this build'}
      </div>
      {off.phase === 'core' && (
        <button class="ghost small storage-save" onClick={saveAll}
          title="Download every program and bundled pseudopotential now, for use without network">
          Save everything ({mb(off.totalBytes - off.bytes)})</button>
      )}
      {stats && !stats.unavailable && (
        <div class="storage-cache" title="Runs with the same inputs, pseudopotentials and programs are replayed instead of computed">
          <label><input type="checkbox" checked={on} onChange={(e) => { setCacheEnabled(e.currentTarget.checked); setOn(e.currentTarget.checked); }} /> Result cache</label>
          <span class="hint">{stats.runs} {stats.runs === 1 ? 'run' : 'runs'} · {mb(stats.bytes)}</span>
          {stats.runs > 0 && <button class="ghost small" onClick={() => cacheClear().then(() => cacheStats().then(setStats))}>Clear</button>}
        </div>
      )}
    </div>
  );
}
