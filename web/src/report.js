// "Report a problem": a GitHub issue, pre-filled with where it happened, the error, the browser and the input.
// Nothing is sent by the app: the link opens GitHub's form, and the user decides what to submit.
/* global __CORE_VERSION__ */
export const SOURCE_URL = import.meta.env.VITE_SOURCE_URL || '';
const GITHUB = /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/.test(SOURCE_URL) ? SOURCE_URL.replace(/\/$/, '') : null;
export const canReport = !!GITHUB;

/** URL of a new issue; `ctx`: {lesson, system, error, input}. Long inputs are cut so the URL stays below ~7 kB. */
export function issueUrl({ lesson, system, error, input } = {}) {
  if (!GITHUB) return null;
  const where = lesson ? `${lesson.title}${system ? ` · ${system}` : ''} (\`#${location.hash.slice(1)}\`)` : 'the start page';
  const title = error ? `${lesson?.title || 'App'}: ${error.split('\n')[0].slice(0, 80)}` : `Problem in ${lesson?.title || 'Plane-Wave Lab'}`;
  const core = typeof __CORE_VERSION__ === 'string' ? __CORE_VERSION__ : '?';
  let body = [
    '**What happened, and what did you expect?**', '', '<!-- please describe -->', '',
    `**Where:** ${where}`,
    error ? `**Error shown:** \`${error.split('\n')[0]}\`` : null,
    `**Browser:** ${navigator.userAgent}`,
    `**Build:** core ${core}`,
  ].filter((l) => l !== null).join('\n');
  if (input) {
    const cut = input.length > 2500 ? input.slice(0, 2500) + '\n… (cut)' : input;
    body += `\n\n<details><summary>Input</summary>\n\n\`\`\`\n${cut}\n\`\`\`\n</details>\n`;
  }
  return `${GITHUB}/issues/new?${new URLSearchParams({ title, body })}`;
}
