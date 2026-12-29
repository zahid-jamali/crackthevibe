import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';

/** @param {string} path Project-relative file path. */
export default function languageFor(path) {
  if (/\.(?:js|mjs|cjs|jsx)$/i.test(path)) return { name: 'JavaScript', extension: javascript({ jsx: /\.jsx$/i.test(path) }) };
  if (/\.json$/i.test(path)) return { name: 'JSON', extension: json() };
  return { name: 'Plain text', extension: [] };
}
