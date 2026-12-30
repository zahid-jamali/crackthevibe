import { useState } from 'react';
import { requestJson } from './api.js';

/** @param {{slug: string, files: {path: string, content: string}[]}} props */
export default function BrowserPreview({ slug, files }) {
  const html = files.filter(({ path }) => /\.html$/i.test(path));
  const [selection, setSelection] = useState('');
  const [preview, setPreview] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const entry = selection || html.find(({ path }) => /(?:^|\/)index\.html$/i.test(path))?.path || html[0]?.path;

  async function launch(event) {
    event.preventDefault();
    if (pending || !entry) return;
    setPending(true);
    setError('');
    try {
      setPreview(await requestJson(`/api/previews/${slug}`, { data: { files, entry } }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="browser-preview">
      <h2 id="browser-preview" className="text-sm font-semibold">Browser preview</h2>
      {!entry ? <p className="workspace-empty">This challenge has no HTML entry.</p> : (
        <>
          <form onSubmit={launch} className="mt-2 flex flex-wrap items-end gap-2">
            <label className="min-w-0 grow text-sm font-medium">HTML entry
              <select className="mt-1 block w-full rounded border border-neutral-400 bg-white p-2 font-mono text-sm" value={entry}
                onChange={(event) => setSelection(event.target.value)}>
                {html.map(({ path }) => <option key={path}>{path}</option>)}
              </select>
            </label>
            <button type="submit" className="workspace-action" disabled={pending}>
              {pending ? 'Starting preview…' : preview ? 'Refresh preview' : 'Start preview'}
            </button>
          </form>
          {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
          {preview ? (
            <iframe className="workspace-browser-frame mt-3 w-full rounded border border-neutral-300 bg-white"
              title="Isolated frontend preview" src={preview.url} sandbox="allow-scripts" referrerPolicy="no-referrer" />
          ) : !error && <p className="workspace-empty">Start a preview to view your draft HTML.</p>}
        </>
      )}
    </section>
  );
}
