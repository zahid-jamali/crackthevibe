import { useEffect, useState } from 'react';
import { requestJson } from './api.js';
import { loadDraft, storeDraft } from './drafts.js';

const button = 'rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';
const tabs = ['Task', 'Files', 'Code', 'Report'];
const labels = {
  queued: '◷ Queued', running: '◷ Running', passed: '✓ Passed', failed: '× Failed', error: '! Could not grade',
};
const active = (status) => status === 'queued' || status === 'running';
const pendingReport = ({ reportStatus }) => reportStatus === 'queued' || reportStatus === 'grading';
const reportLabels = {
  awaiting_tests: 'Report saved. Grading starts after the code passes.',
  ineligible: 'Report bonuses require a passing code submission.',
  already_counted: 'Only the first eligible report can earn a bonus.',
  queued: 'Report is waiting for grading.',
  grading: 'Grading report…',
  error: 'Report grading could not finish. Your code points are saved.',
};

/** @param {{slug: string, onClose: () => void, onSolved: (slug: string) => void}} props */
export default function Workspace({ slug, onClose, onSolved }) {
  const [project, setProject] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    requestJson(`/api/projects/${slug}/workspace`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setProject(value); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [slug, retry]);

  return (
    <section className="mx-auto mb-16 max-w-6xl px-6" aria-labelledby="workspace-title">
      <button type="button" className={button} onClick={onClose}>Back to challenges</button>
      <h1 id="workspace-title" className="mt-4 break-words text-3xl font-semibold">{project?.title ?? 'Challenge workspace'}</h1>
      {error ? (
        <div className="mt-4">
          <p role="alert">{error}</p>
          <button className={button} type="button" onClick={() => { setError(''); setRetry(retry + 1); }}>Retry</button>
        </div>
      ) : project ? <Editor project={project} onSolved={onSolved} />
        : <p className="mt-4" role="status">Loading challenge…</p>}
    </section>
  );
}

function Editor({ project, onSolved }) {
  const [draft, setDraft] = useState(() => loadDraft(project));
  const [path, setPath] = useState(project.entry);
  const [tab, setTab] = useState('Task');
  const [attempts, setAttempts] = useState(project.attempts);
  const initialActive = project.attempts.find(({ status }) => active(status));
  const [runningId, setRunningId] = useState(initialActive?.id ?? null);
  const [selectedId, setSelectedId] = useState((initialActive ?? project.attempts[0])?.id ?? null);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [resultError, setResultError] = useState('');
  const [retry, setRetry] = useState(0);
  const [draftSaved, setDraftSaved] = useState(true);
  const current = draft.files.find((file) => file.path === path);
  const busy = pending || Boolean(runningId);

  useEffect(() => { setDraftSaved(storeDraft(project, draft)); }, [project, draft]);

  useEffect(() => {
    if (!selectedId && !runningId) return;
    const controller = new AbortController();
    let timer;
    let delay = 2_000;
    async function refresh() {
      try {
        const ids = new Set([selectedId, runningId].filter(Boolean));
        const entries = await Promise.all([...ids].map((id) => requestJson(`/api/submissions/${id}`, { signal: controller.signal })));
        if (controller.signal.aborted) return;
        const viewed = entries.find(({ id }) => id === selectedId);
        const running = entries.find(({ id }) => id === runningId);
        if (viewed) setResult(viewed);
        setAttempts((previous) => previous.map((attempt) => entries.find(({ id }) => id === attempt.id) ?? attempt));
        setResultError('');
        if (entries.some((entry) => entry.status === 'passed' && !pendingReport(entry))) onSolved(project.slug);
        if (running && !active(running.status)) setRunningId(null);
        if (entries.some((entry) => active(entry.status) || pendingReport(entry))) {
          timer = setTimeout(refresh, delay);
          delay = Math.min(delay * 2, 10_000);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setResultError(failure.message);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [project.slug, selectedId, runningId, onSolved, retry]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setPending(true);
    setError('');
    try {
      const entry = await requestJson('/api/submissions', { data: { slug: project.slug, ...draft } });
      const queued = { ...entry, points: 0 };
      setAttempts((previous) => [queued, ...previous].slice(0, 20));
      setResult(null);
      setSelectedId(entry.id);
      setRunningId(entry.id);
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) {
        requestJson(`/api/projects/${project.slug}/workspace`).then(({ attempts: recent }) => {
          const currentRun = recent.find(({ status }) => active(status));
          setAttempts(recent);
          if (currentRun) {
            setSelectedId(currentRun.id);
            setRunningId(currentRun.id);
          }
        }).catch((refreshError) => setError(refreshError.message));
      }
    } finally {
      setPending(false);
    }
  }

  function updateFile(content) {
    setDraft((previous) => ({
      ...previous, files: previous.files.map((file) => file.path === path ? { ...file, content } : file),
    }));
  }

  function reset() {
    if (globalThis.confirm('Discard your local changes and report for this challenge?')) {
      setDraft({ files: project.files, report: '' });
    }
  }

  return (
    <>
      <div className="my-4 flex flex-wrap gap-2 lg:hidden" aria-label="Workspace sections">
        {tabs.map((name) => (
          <button className={button} key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>
      <form className="mt-4 lg:grid lg:grid-cols-[1fr_2fr] lg:gap-6" onSubmit={submit}>
        <div className="min-w-0">
          <section className={tab === 'Task' ? '' : 'hidden lg:block'}>
            <h2 className="font-semibold">Task · {project.points} points</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-neutral-700">{project.requirements}</p>
          </section>
          <section className={tab === 'Files' ? 'lg:mt-5' : 'hidden lg:mt-5 lg:block'}>
            <h2 className="font-semibold">Files</h2>
            <ul className="mt-2 space-y-1">
              {draft.files.map((file) => (
                <li key={file.path}>
                  <button type="button" className="w-full break-all rounded border border-neutral-300 p-2 text-left font-mono text-sm aria-pressed:bg-neutral-100"
                    aria-pressed={path === file.path} onClick={() => { setPath(file.path); setTab('Code'); }}>{file.path}</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="min-w-0">
          <label className={tab === 'Code' ? 'block' : 'hidden lg:block'}>
            <span className="break-all font-semibold">Code · {current?.path}</span>
            <textarea className="mt-2 block min-h-80 w-full resize-y rounded border border-neutral-400 p-3 font-mono text-sm leading-relaxed"
              value={current?.content ?? ''} onChange={(event) => updateFile(event.target.value)}
              wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
          </label>
          <label className={tab === 'Report' ? 'block lg:mt-4' : 'hidden lg:mt-4 lg:block'}>
            <span className="font-semibold">Report (optional)</span>
            <textarea className="mt-2 block w-full rounded border border-neutral-400 p-3" rows={4} maxLength={20_000}
              value={draft.report} onChange={(event) => setDraft((previous) => ({ ...previous, report: event.target.value }))} />
          </label>
          <p className="mt-3 text-sm text-neutral-700" role="status">{draftSaved ? 'Draft saved on this device.' : 'Draft could not save on this device. Keep this tab open to keep your edits.'}</p>
          {error && <p className="mt-2" role="alert">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="rounded bg-black px-4 py-2 text-white disabled:opacity-50" type="submit" disabled={busy}>
              {busy ? 'Submission in progress…' : 'Submit solution'}
            </button>
            <button className={button} type="button" onClick={reset}>Discard draft</button>
          </div>
        </div>
      </form>
      <section className="mt-8" aria-label="Submission results">
        <h2 className="font-semibold">Submission results</h2>
        {!attempts.length && <p className="mt-2">Your results will appear after you submit.</p>}
        {attempts.length > 0 && (
          <label className="mt-2 block">Attempt
            <select className="ml-2 max-w-full rounded border border-neutral-400 p-2" value={selectedId ?? ''}
              onChange={(event) => { setResult(null); setResultError(''); setSelectedId(event.target.value); }}>
              {attempts.map((attempt, index) => <option key={attempt.id} value={attempt.id}>
                {attempt.createdAt ? new Date(attempt.createdAt).toLocaleString() : 'Latest'} · {labels[attempt.status]}{index === 0 ? ' (latest)' : ''}
              </option>)}
            </select>
          </label>
        )}
        {resultError && (
          <div className="mt-3"><p role="alert">{resultError}</p>
            <button className={button} type="button" onClick={() => setRetry((count) => count + 1)}>Retry status</button>
          </div>
        )}
        {selectedId && !result && !resultError && <p className="mt-3" role="status">Loading result…</p>}
        {result?.id === selectedId && result && (
          <div className="mt-3 rounded border border-neutral-300 p-4">
            <p className="font-semibold" role="status">{labels[result.status]}</p>
            {active(result.status) && <p className="mt-2">Waiting for sandbox results.</p>}
            {result.status === 'error' && <p className="mt-2">The run could not finish. You can submit again.</p>}
            {!active(result.status) && <p className="mt-2">{result.points} points</p>}
            {result.checks.length > 0 && <ol className="mt-2 list-inside list-decimal">
              {result.checks.map((passed, index) => <li key={index}>{passed ? '✓ Passed' : '× Failed'}</li>)}
            </ol>}
            {result.reportStatus === 'graded' ? (
              <p className="mt-2" role="status">Report score {result.reportScore}/100 · +{result.reportBonus} bonus points</p>
            ) : result.reportSaved && <p className="mt-2" role="status">{reportLabels[result.reportStatus]}</p>}
          </div>
        )}
      </section>
    </>
  );
}
