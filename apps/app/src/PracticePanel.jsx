import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const field = 'w-full rounded border border-neutral-400 bg-white px-2 py-1.5 text-sm focus-visible:outline-2';
const active = (run) => run?.status === 'queued' || run?.status === 'running';
const errors = {
  challenge_unreachable: 'The app did not start listening. Check the entry file and the supplied HOST and PORT.',
  request_failed: 'The request failed or timed out. Check the route and its handler, then run again.',
  sandbox_execution_failed: 'The worker could not start this run. Try again. If it keeps failing, contact the platform operator.',
};

/** @param {{slug: string, files: {path: string, content: string}[]}} props */
export default function PracticePanel({ slug, files }) {
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('/');
  const [body, setBody] = useState('');
  const [run, setRun] = useState(null);
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const canSendBody = !['GET', 'HEAD'].includes(method);
  const endpoint = `/api/practice-runs/${slug}`;

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const value = await requestJson(endpoint, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setRun(value.run);
        setStatusError('');
        if (active(value.run)) timer = setTimeout(load, 3000);
      } catch (failure) {
        if (!controller.signal.aborted) setStatusError(failure.message);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, refresh]);

  async function practice(event) {
    event.preventDefault();
    if (pending || active(run) || statusError) return;
    setPending(true);
    setError('');
    try {
      const request = { method, path: path.trim(), ...(canSendBody && body && { body }) };
      const next = await requestJson(endpoint, { data: { files, request } });
      setRun(next);
      setRefresh((current) => current + 1);
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) setRefresh((current) => current + 1);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="practice-heading">
      <h2 className="text-sm font-semibold" id="practice-heading">Run app</h2>
      <p className="mt-1 text-sm text-neutral-700">Send an HTTP request to a fresh sandbox running your current draft.</p>
      <form className="mt-3 grid gap-3" onSubmit={practice}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
          <label className="grid gap-1 text-sm font-medium">Method
            <select className={field} value={method} onChange={(event) => setMethod(event.target.value)}>
              {methods.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Path
            <input className={`${field} font-mono`} value={path} maxLength={2048} required
              autoCapitalize="off" spellCheck={false} placeholder="/health"
              onChange={(event) => setPath(event.target.value)} />
          </label>
        </div>
        {canSendBody && <label className="grid gap-1 text-sm font-medium">JSON body
          <textarea className={`${field} font-mono`} value={body} rows={3} maxLength={8192} spellCheck={false}
            onChange={(event) => setBody(event.target.value)} />
        </label>}
        <button className="portal-primary justify-self-start" type="submit" disabled={pending || active(run) || Boolean(statusError)}>
          {pending ? 'Queueing…' : 'Run request'}
        </button>
      </form>
      {error && <p className="mt-3 text-sm" role="alert">{error}</p>}
      {statusError && (
        <div className="mt-3 text-sm">
          <p role="alert">{statusError}</p>
          <button className="mt-2 rounded border border-neutral-400 px-3 py-1.5 focus-visible:outline-2"
            type="button" onClick={() => setRefresh((value) => value + 1)}>Retry run status</button>
        </div>
      )}
      {active(run) && <p className="mt-3 text-sm" role="status">{run.status === 'queued' ? 'Waiting for a worker…' : 'App starting or request running…'}</p>}
      {run?.status === 'error' && <p className="mt-3 text-sm" role="alert">{errors[run.result?.error] ?? 'This run expired. Start a new run to try again.'}</p>}
      {run?.status === 'finished' && run.result && (
        <div className="mt-3 rounded border border-neutral-300 bg-neutral-50">
          <p className="break-words border-b border-neutral-200 px-3 py-2 text-sm font-medium" role="status">
            HTTP {run.result.status} · {run.result.durationMs} ms{run.result.contentType && ` · ${run.result.contentType}`}
          </p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all px-3 py-2 text-sm"
            aria-label="Response body" tabIndex={0}>{run.result.body || '(Empty body)'}</pre>
          {run.result.truncated && <p className="px-3 pb-2 text-xs text-neutral-700">Showing the first 8 KiB of the response.</p>}
        </div>
      )}
    </section>
  );
}
