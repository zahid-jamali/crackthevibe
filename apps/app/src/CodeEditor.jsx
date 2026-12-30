import { useLayoutEffect, useRef, useState } from 'react';
import { basicSetup } from 'codemirror';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const theme = EditorView.theme({
  '&': { height: '100%', color: '#e3e7ec', backgroundColor: '#16191e' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', fontSize: '0.875rem', lineHeight: '1.65' },
  '.cm-content': { padding: '0.875rem 0', caretColor: '#f8fafc' },
  '.cm-line': { padding: '0 0.875rem' },
  '.cm-gutters': { backgroundColor: '#16191e', color: '#a1aab9', borderRight: '1px solid #353a44' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#242932' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, & ::selection': { backgroundColor: '#365479' },
  '.cm-panels': { color: '#e2e8f0', backgroundColor: '#242932' },
  '&.cm-focused': { outline: '2px solid #93c5fd', outlineOffset: '-2px' },
}, { dark: true });

const highlight = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.bool, tags.null], color: '#d8b4fe' },
  { tag: [tags.string, tags.regexp], color: '#a7f3d0' },
  { tag: tags.number, color: '#fcd34d' },
  { tag: tags.comment, color: '#a1aab9', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.propertyName)], color: '#93c5fd' },
]));
const wrapping = new Compartment();
const unwrapped = [];

function cursorLabel(state) {
  const cursor = state.selection.main.head;
  const line = state.doc.lineAt(cursor);
  return `Ln ${line.number}, Col ${cursor - line.from + 1}`;
}

/** @param {{path: string, content: string, onChange: (path: string, content: string) => void, languageFor: typeof import('./code-languages.js').default}} props */
export default function CodeEditor({ path, content, onChange, languageFor }) {
  const mount = useRef(null);
  const view = useRef(null);
  const documents = useRef(new Map());
  const [cursor, setCursor] = useState('Ln 1, Col 1');
  const [language, setLanguage] = useState('');
  const [wrapLines, setWrapLines] = useState(false);
  const nonce = document.querySelector('meta[name="ctv-style-nonce"]')?.content ?? '';

  useLayoutEffect(() => {
    const editor = new EditorView({
      parent: mount.current,
      extensions: [EditorView.cspNonce.of(nonce)],
    });
    if (document.defaultView.getComputedStyle(editor.scrollDOM).display !== 'flex') {
      editor.destroy();
      throw new Error('Editor styles could not load');
    }
    view.current = editor;
    return () => editor.destroy();
  }, [nonce]);

  useLayoutEffect(() => {
    const editor = view.current;
    const cached = documents.current.get(path);
    if (cached?.content === content) {
      if (editor.state !== cached.state) editor.setState(cached.state);
      const wrap = wrapLines ? EditorView.lineWrapping : unwrapped;
      if (wrapping.get(editor.state) !== wrap) editor.dispatch({ effects: wrapping.reconfigure(wrap) });
      setLanguage(cached.language);
      setCursor(cursorLabel(editor.state));
      return;
    }

    const { name, extension } = languageFor(path);
    const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
    const state = EditorState.create({
      doc: content,
      extensions: [
        basicSetup, theme, highlight, extension, wrapping.of(wrapLines ? EditorView.lineWrapping : unwrapped),
        EditorView.cspNonce.of(nonce),
        EditorView.contentAttributes.of({ 'aria-label': `Edit ${path}`, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorView.updateListener.of((update) => {
          const previous = documents.current.get(path);
          if (!update.selectionSet && !update.docChanged) {
            documents.current.set(path, { ...previous, state: update.state });
            return;
          }
          const next = update.docChanged ? update.state.doc.sliceString(0, update.state.doc.length, lineEnding) : previous.content;
          documents.current.set(path, { state: update.state, content: next, language: name });
          setCursor(cursorLabel(update.state));
          if (update.docChanged) onChange(path, next);
        }),
      ],
    });
    documents.current.set(path, { state, content, language: name });
    editor.setState(state);
    setLanguage(name);
    setCursor(cursorLabel(state));
  }, [path, content, languageFor, nonce, onChange, wrapLines]);

  return (
    <>
      <div className="min-h-0 flex-1" ref={mount} />
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#353a44] bg-[#20242b] px-3 py-1 text-xs text-slate-200">
        <span>{language}</span>
        <span className="hidden sm:inline">Ctrl / ⌘ + F to find</span>
        <button type="button" aria-pressed={wrapLines} className="ml-auto rounded px-2 py-1 hover:bg-slate-700 focus-visible:outline-2 aria-pressed:bg-slate-700"
          onClick={() => setWrapLines((value) => !value)}>Wrap lines</button>
        <span className="font-mono tabular-nums">{cursor}</span>
      </div>
    </>
  );
}
