import { render } from 'preact';
import { App, normalizeHash } from './App.jsx';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles.css';

normalizeHash();
render(<App />, document.getElementById('app'));

// sliders draw their track filled up to the value (styles.css: --fill); covers every range input, also those inside lessons
const fill = (el) => {
  const min = +el.min || 0, max = el.max === '' ? 100 : +el.max;
  el.style.setProperty('--fill', `${(100 * (+el.value - min)) / (max - min || 1)}%`);
};
document.addEventListener('input', (e) => { if (e.target.type === 'range') fill(e.target); }, true);
// toggle groups and tab bars show their state with the "on" class; give screen readers the same information
const TOGGLES = '.segmented button, .view-toggle button, .system-chips .chip, .gb-protos .gb-proto, .recipes .recipe, .step-tabs .step-tab';
function syncAria(root) {
  root.querySelectorAll(TOGGLES).forEach((b) => b.setAttribute('aria-pressed', String(b.classList.contains('on'))));
  root.querySelectorAll('.tabs').forEach((t) => {
    t.setAttribute('role', 'tablist');
    t.querySelectorAll(':scope > button').forEach((b) => { b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(b.classList.contains('on'))); });
  });
}
let queued = 0;
const app = document.getElementById('app');
new MutationObserver(() => {
  if (queued) return;
  queued = requestAnimationFrame(() => { queued = 0; document.querySelectorAll('input[type=range]').forEach(fill); syncAria(app); });
}).observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['min', 'max', 'class'] });

// offline use (production builds only: the dev server's modules are not precached)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* e.g. file:// or blocked */ }));
}
