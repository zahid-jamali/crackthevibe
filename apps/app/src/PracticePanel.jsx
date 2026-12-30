import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const field = 'w-full rounded border border-neutral-400 bg-white px-2 py-2 text-sm focus-visible:outline-2';
const active = (run) => run?.status === 'queued' || run?.status === 'running';
const errors = {
  challenge_unreachable: 'The app did not start listening. Check the entry file and the supplied HOST and PORT.',
  request_failed: 'The request failed or timed out. Check the route and its handler, then run again.',
  sandbox_execution_failed: 'The worker could not start this run. Try again. If it keeps failing, contact the platform operator.',
};

/** @param {{slug: string, files: {path: string, content: string}[], terminal: boolean}} props */
export default function PracticePanel({ slug, files, terminal }) {
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('/');
  const [body, setBody] = useState('');
  const [stdin, setStdin] = useState('');
  const [argumentsText, setArgumentsText] = useState('');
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
      const args = argumentsText.split(/\r?\n/).filter(Boolean);
      if (terminal && (args.length > 16 || args.some((argument) => argument.length > 256))) {
        setError('Use up to 16 arguments, each at most 256 characters.');
        return;
      }
      const request = terminal ? { mode: 'terminal', stdin, args }
        : { method, path: path.trim(), ...(canSendBody && body && { body }) };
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
      <h2 className="text-sm font-semibold" id="practice-heading">{terminal ? 'Run the entry file' : 'HTTP request'}</h2>
      {terminal && <p className="mt-1 text-sm text-neutral-700">Run your Node.js draft once and inspect the exit code and output.</p>}
      <form className="mt-2 grid gap-3" onSubmit={practice}>
        {!terminal && <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2">
          <label className="grid min-w-0 gap-1 text-xs font-medium">Method
            <select className={field} value={method} onChange={(event) => setMethod(event.target.value)}>
              {methods.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium">Path
            <input className={`${field} font-mono`} value={path} maxLength={2048} required
              autoCapitalize="off" spellCheck={false} placeholder="/health"
              onChange={(event) => setPath(event.target.value)} />
          </label>
          <button className="workspace-action" type="submit" disabled={pending || active(run) || Boolean(statusError)}>
            {pending ? 'Queueing…' : 'Send request'}
          </button>
        </div>}
        {!terminal && canSendBody && <label className="grid gap-1 text-sm font-medium">JSON body
          <textarea className={`${field} font-mono`} value={body} rows={3} maxLength={8192} spellCheck={false}
            onChange={(event) => setBody(event.target.value)} />
        </label>}
        {terminal && <>
          <details>
            <summary className="w-fit cursor-pointer py-1 text-sm text-neutral-700">Arguments and standard input</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">Arguments, one per line
                <textarea className={`${field} font-mono`} value={argumentsText} rows={3} maxLength={4112} spellCheck={false}
                  onChange={(event) => setArgumentsText(event.target.value)} />
              </label>
              <label className="grid gap-1 text-sm font-medium">Standard input
                <textarea className={`${field} font-mono`} value={stdin} rows={3} maxLength={8192} spellCheck={false}
                  onChange={(event) => setStdin(event.target.value)} />
              </label>
            </div>
          </details>
          <button className="workspace-action justify-self-start" type="submit" disabled={pending || active(run) || Boolean(statusError)}>
            {pending ? 'Queueing…' : 'Run program'}
          </button>
        </>}
      </form>
      {error && <p className="mt-3 text-sm" role="alert">{error}</p>}
      {statusError && (
        <div className="mt-3 text-sm">
          <p role="alert">{statusError}</p>
          <button className="mt-2 rounded border border-neutral-400 px-3 py-1.5 focus-visible:outline-2"
            type="button" onClick={() => setRefresh((value) => value + 1)}>Retry run status</button>
        </div>
      )}
      {active(run) && <p className="workspace-empty" role="status">{run.status === 'queued' ? 'Queued · Waiting for a worker' : 'Running in the sandbox…'}</p>}
      {run?.status === 'error' && <p className="mt-3 text-sm" role="alert">{errors[run.result?.error] ?? 'This run expired. Start a new run to try again.'}</p>}
      {!pending && !error && !statusError && (!run || (run.status === 'finished' && (run.result?.mode === 'terminal') !== terminal))
        && <p className="workspace-empty">{terminal ? 'Program output will appear here.' : 'The sandbox response will appear here.'}</p>}
      {run?.status === 'finished' && run.result?.mode === 'terminal' && terminal && <TerminalOutput result={run.result} />}
      {run?.status === 'finished' && run.result && !run.result.mode && !terminal && (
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

function TerminalOutput({ result }) {
  return (
    <section className="mt-3 rounded bg-[#16191e] p-3 text-slate-100" aria-label="Terminal output">
      <p role="status" className="text-sm font-medium">
        {result.timedOut ? 'Timed out' : result.exitCode === null ? 'Program terminated' : `Exit code ${result.exitCode}`}
        {' · '}{result.durationMs} ms
      </p>
      <h3 className="mt-3 text-xs font-semibold text-slate-300">Standard output</h3>
      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-sm" tabIndex={0}>{result.stdout || '(Empty)'}</pre>
      {result.stderr && <>
        <h3 className="mt-3 text-xs font-semibold text-slate-300">Standard error</h3>
        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-sm" tabIndex={0}>{result.stderr}</pre>
      </>}
      {result.truncated && <p className="mt-3 text-xs text-slate-300">Output was capped at 4 KiB per stream.</p>}
    </section>
  );
}
