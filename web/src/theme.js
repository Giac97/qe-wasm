// Colour theme: 'auto' follows the system, 'light' / 'dark' override it.
// index.html sets <html data-theme> before the first paint (same logic, inline), this module keeps it in sync.
import { useEffect, useState } from 'preact/hooks';

const KEY = 'pwlab.theme';
const ORDER = ['auto', 'light', 'dark'];
const media = () => window.matchMedia?.('(prefers-color-scheme: light)');

export function themePref() {
  try { return ORDER.includes(localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : 'auto'; } catch { return 'auto'; }
}

export const resolveTheme = (pref) => (pref === 'auto' ? (media()?.matches ? 'light' : 'dark') : pref);

function apply(pref) {
  const t = resolveTheme(pref);
  document.documentElement.dataset.theme = t;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || (t === 'light' ? '#f5f4f1' : '#0a0d13'));
  return t;
}

/** [preference, cycle to the next one, resolved 'light' | 'dark'] */
export function useTheme() {
  const [pref, setPref] = useState(themePref);
  const [theme, setTheme] = useState(() => resolveTheme(pref));
  useEffect(() => {
    setTheme(apply(pref));
    if (pref !== 'auto') return;
    const m = media();
    const on = () => setTheme(apply('auto'));
    m?.addEventListener?.('change', on);
    return () => m?.removeEventListener?.('change', on);
  }, [pref]);
  const cycle = () => {
    const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
    setPref(next);
  };
  return [pref, cycle, theme];
}
