import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { requestJson } from './api.js';
import { loadDraft, storeDraft } from './drafts.js';
import ProjectFiles from './ProjectFiles.jsx';

const CodeEditor = lazy(async () => {
  const [{ default: Editor }, { default: languageFor }] = await Promise.all([
    import('./CodeEditor.jsx'), import('./code-languages.js'),
  ]);
  return { default: (props) => <Editor {...props} languageFor={languageFor} /> };
});

class EditorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { path, content, onChange } = this.props;
    if (!this.state.failed) {
      return (
        <Suspense fallback={<p className="p-4" role="status">Loading editor…</p>}>
          <CodeEditor path={path} content={content} onChange={onChange} />
        </Suspense>
      );
    }
    return (
      <>
        <p className="bg-neutral-100 px-3 py-2 text-sm" role="status">Advanced editor unavailable. You can keep editing in plain text.</p>
        <textarea className="block min-h-80 w-full resize-y bg-white p-3 font-mono text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
          aria-label={`Edit ${path}`} value={content} onChange={(event) => onChange(path, event.target.value)}
          wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      </>
    );
  }
}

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
    <section className="portal-page max-w-7xl" aria-labelledby="workspace-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className={button} onClick={onClose}>← Challenges</button>
        {project && <a className={button} href={`/api/projects/${slug}/starter.zip`} download>Download starter ZIP</a>}
      </div>
      <h1 id="workspace-title" className="portal-title mt-5 break-words">{project?.title ?? 'Challenge workspace'}</h1>
      {project && <p className="mt-2 break-words text-neutral-700">{project.summary}</p>}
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
  const [openFiles, setOpenFiles] = useState([project.entry]);
  const [editorRevision, setEditorRevision] = useState(0);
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
  const changed = new Set(draft.files.filter((file, index) => file.content !== project.files[index].content).map((file) => file.path));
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

  const updateFile = useCallback((editedPath, content) => {
    setDraft((previous) => ({
      ...previous, files: previous.files.map((file) => file.path === editedPath ? { ...file, content } : file),
    }));
  }, []);

  function reset() {
    if (globalThis.confirm('Discard your local changes and report for this challenge?')) {
      setDraft({ files: project.files, report: '' });
      setEditorRevision((previous) => previous + 1);
    }
  }

  function openFile(nextPath) {
    setOpenFiles((previous) => previous.includes(nextPath) ? previous : [...previous, nextPath]);
    setPath(nextPath);
    setTab('Code');
  }

  function closeFile(closedPath) {
    const next = openFiles.filter((file) => file !== closedPath);
    if (!next.length) return;
    if (path === closedPath) setPath(next[Math.max(0, openFiles.indexOf(closedPath) - 1)]);
    setOpenFiles(next);
  }

  return (
    <>
      <div className="my-4 flex flex-wrap gap-2 lg:hidden" aria-label="Workspace sections">
        {tabs.map((name) => (
          <button className={`${button} aria-pressed:bg-neutral-950 aria-pressed:text-white`} key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>
      <form className="mt-5 lg:grid lg:grid-cols-[minmax(15rem,1fr)_minmax(0,3fr)] lg:items-start lg:gap-5" onSubmit={submit}>
        <div className={`portal-panel ${tab === 'Task' || tab === 'Files' ? 'mb-4 lg:mb-0' : 'hidden lg:block'}`}>
          <section className={tab === 'Task' ? '' : 'hidden lg:block'}>
            <h2 className="font-semibold">Task · {project.points} points</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-neutral-700">{project.requirements}</p>
          </section>
          <section className={tab === 'Files' ? 'lg:mt-5' : 'hidden lg:mt-5 lg:block'}>
            <ProjectFiles files={project.files} selected={path} changed={changed} onOpen={openFile} />
          </section>
        </div>
        <div className="portal-panel">
          <section className={tab === 'Code' ? '' : 'hidden lg:block'} aria-label="Code editor">
            <div className="overflow-hidden rounded-lg border border-neutral-300">
              <ul className="flex overflow-x-auto border-b border-neutral-300 bg-neutral-100" aria-label="Open files">
                {openFiles.map((file) => (
                  <li className={`flex shrink-0 items-center border-r border-neutral-300 ${file === path ? 'bg-white' : ''}`} key={file}>
                    <button type="button" aria-pressed={file === path} title={file}
                      aria-label={changed.has(file) ? `${file}, modified` : file}
                      className="max-w-48 truncate px-3 py-2.5 font-mono text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 aria-pressed:font-semibold"
                      onClick={() => setPath(file)}>{file.split('/').at(-1)}{changed.has(file) && <span aria-hidden="true"> ●</span>}</button>
                    {openFiles.length > 1 && (
                      <button type="button" aria-label={`Close ${file}`} title={`Close ${file}`}
                        className="mr-1 rounded px-2 py-1 text-lg leading-none hover:bg-neutral-200 focus-visible:outline-2"
                        onClick={() => closeFile(file)}>×</button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="break-all border-b border-neutral-200 px-3 py-1.5 font-mono text-xs text-neutral-700">{path}</div>
              <EditorBoundary key={editorRevision} path={path} content={current?.content ?? ''} onChange={updateFile} />
            </div>
          </section>
          <div className={tab === 'Report' ? 'block lg:mt-4' : 'hidden lg:mt-4 lg:block'}>
            <label className="font-semibold" htmlFor="solution-report">Report (optional)</label>
            <p className="mt-1 text-sm text-neutral-700" id="solution-report-hint">Describe the bugs, how you fixed them, and any further improvements.</p>
            <textarea className="mt-2 block w-full rounded border border-neutral-400 p-3" rows={4} maxLength={20_000}
              id="solution-report" aria-describedby="solution-report-hint"
              value={draft.report} onChange={(event) => setDraft((previous) => ({ ...previous, report: event.target.value }))} />
          </div>
          <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-4 rounded-b-xl border-t border-neutral-200 bg-white px-4 py-3 sm:-mx-5 sm:-mb-5 sm:px-5">
            {error && <p className="mb-2" role="alert">{error}</p>}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button className="portal-primary" type="submit" disabled={busy}>
                {busy ? 'Submission in progress…' : 'Submit solution'}
              </button>
              <button className={button} type="button" onClick={reset}>Discard draft</button>
              <p className="text-sm text-neutral-700 sm:ml-auto" role="status">{draftSaved ? 'Draft saved on this device.' : 'Draft could not save on this device. Keep this tab open to keep your edits.'}</p>
            </div>
          </div>
        </div>
      </form>
      <section className="portal-panel mt-5" aria-label="Submission results">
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
            {!active(result.status) && <p className="mt-2 text-lg font-semibold">{result.points} total points</p>}
            {result.checks.length > 0 && <ol className="mt-2 list-inside list-decimal">
              {result.checks.map((passed, index) => <li key={index}>{passed ? '✓ Passed' : '× Failed'}</li>)}
            </ol>}
            {result.reportStatus === 'graded' ? (
              <p className="mt-2" role="status">{result.codePoints} code points · Report score {result.reportScore}/100 · +{result.reportBonus} bonus points</p>
            ) : result.reportSaved && <p className="mt-2" role="status">{reportLabels[result.reportStatus]}</p>}
          </div>
        )}
      </section>
    </>
  );
}
