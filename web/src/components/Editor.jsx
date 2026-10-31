import { useEffect, useRef } from 'preact/hooks';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { StreamLanguage, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

// Highlighting for pw.x input: &namelists, keys, strings, logicals, numbers, CARDS, comments.
const pwInput = StreamLanguage.define({
  token(stream) {
    if (stream.sol() && stream.match(/^\s*&\w+/)) return 'keyword';
    if (stream.sol() && stream.match(/^\s*\/\s*$/)) return 'keyword';
    if (stream.sol() && stream.match(/^\s*[A-Z_]{4,}\b/)) return 'heading';
    if (stream.match(/^[!#].*/)) return 'comment';
    if (stream.match(/^'[^']*'?/) || stream.match(/^"[^"]*"?/)) return 'string';
    if (stream.match(/^\.(true|false|t|f)\./i)) return 'bool';
    if (stream.match(/^[a-zA-Z_][\w]*(\(\s*\d+\s*(,\s*\d+\s*)*\))?(?=\s*=)/)) return 'propertyName';
    if (stream.match(/^[-+]?(\d+\.?\d*|\.\d+)([eEdD][-+]?\d+)?/)) return 'number';
    if (stream.match(/^[({][^)}]*[)}]/)) return 'meta';
    stream.next();
    return null;
  },
});

const highlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--accent)', fontWeight: '600' },
  { tag: t.heading, color: 'var(--violet)', fontWeight: '600' },
  { tag: t.comment, color: 'var(--faint)', fontStyle: 'italic' },
  { tag: t.string, color: 'var(--green)' },
  { tag: t.bool, color: 'var(--pink)' },
  { tag: t.propertyName, color: 'var(--cyan)' },
  { tag: t.number, color: 'var(--text)' },
  { tag: t.meta, color: 'var(--muted)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '12.5px', background: 'transparent', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.55' },
  '.cm-gutters': { background: 'transparent', border: 'none', color: 'var(--faint)' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'var(--hover)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--selection) !important' },
  '&.cm-focused': { outline: 'none' },
});

export function Editor({ value, onChange, readOnly = false }) {
  const host = useRef(null);
  const view = useRef(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(), history(), drawSelection(), highlightActiveLine(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          pwInput, syntaxHighlighting(highlight), theme,
          EditorState.readOnly.of(readOnly),
          EditorView.updateListener.of((u) => { if (u.docChanged) cb.current?.(u.state.doc.toString()); }),
        ],
      }),
    });
    return () => view.current.destroy();
  }, [readOnly]);

  // external value changes (e.g. lesson controls regenerate the input)
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  return <div class="editor" ref={host} />;
}
