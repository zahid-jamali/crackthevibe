import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { requestJson } from './api.js';
import { loadDraft, storeDraft } from './drafts.js';
import ProjectFiles from './ProjectFiles.jsx';
import PracticePanel from './PracticePanel.jsx';
import TaskBrief from './TaskBrief.jsx';
import BrowserPreview from './BrowserPreview.jsx';
import ProjectDiscussion from './ProjectDiscussion.jsx';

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
        <p className="bg-[#293548] px-3 py-2 text-sm text-white" role="status">Editor styles could not load. Your draft is available below. If reloading does not help, contact the platform operator.</p>
        <textarea className="block min-h-0 w-full flex-1 resize-none bg-[#16191e] p-3 font-mono text-sm text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2"
          aria-label={`Edit ${path}`} value={content} onChange={(event) => onChange(path, event.target.value)}
          wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      </>
    );
  }
}

const tools = { http: 'HTTP', terminal: 'Terminal', browser: 'Browser', submissions: 'Submissions' };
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

  if (project) return <Editor project={project} onClose={onClose} onSolved={onSolved} />;

  return (
    <section className="portal-page" aria-labelledby="workspace-title">
      <button type="button" className="workspace-button" onClick={onClose}>← Challenges</button>
      <h1 id="workspace-title" className="portal-title mt-4">Challenge workspace</h1>
      {error ? <div className="mt-4">
        <p role="alert">{error}</p>
        <button className="workspace-button mt-2" type="button" onClick={() => { setError(''); setRetry(retry + 1); }}>Retry</button>
      </div> : <p className="mt-4" role="status">Loading challenge…</p>}
    </section>
  );
}

function Editor({ project, onClose, onSolved }) {
  const [draft, setDraft] = useState(() => loadDraft(project));
  const [path, setPath] = useState(project.entry);
  const [openFiles, setOpenFiles] = useState([project.entry]);
  const [editorRevision, setEditorRevision] = useState(0);
  const [sidebar, setSidebar] = useState('files');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tool, setTool] = useState('http');
  const [dockOpen, setDockOpen] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [loadedTools, setLoadedTools] = useState({});
  const [openDiscussion, setOpenDiscussion] = useState(false);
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
  const options = useRef(null);
  const filePicker = useRef(null);
  const compactFiles = useRef(null);
  const sidebarTabs = useRef(null);
  const editorRegion = useRef(null);
  const workbenchToggle = useRef(null);
  const current = draft.files.find((file) => file.path === path);
  const changed = new Set(draft.files.filter((file, index) => file.content !== project.files[index].content).map((file) => file.path));
  const busy = pending || Boolean(runningId);
  const latest = attempts[0];
  const hasHtml = project.files.some((file) => /\.html$/i.test(file.path));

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

  async function submit() {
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
      showSubmissions();
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) {
        requestJson(`/api/projects/${project.slug}/workspace`).then(({ attempts: recent }) => {
          const currentRun = recent.find(({ status }) => active(status));
          setAttempts(recent);
          if (currentRun) {
            setSelectedId(currentRun.id);
            setRunningId(currentRun.id);
            showSubmissions();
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
    if (sidebarOpen && compactFiles.current.getClientRects().length) {
      setSidebarOpen(false);
      focusEditor();
    }
  }

  function focusEditor() {
    globalThis.requestAnimationFrame(() => {
      const region = editorRegion.current;
      (region?.querySelector('.cm-content, textarea') ?? region)?.focus();
    });
  }

  function showFilePicker() {
    filePicker.current.showModal();
    filePicker.current.querySelector('input')?.focus();
  }

  function chooseFile(nextPath) {
    filePicker.current.close();
    setDockExpanded(false);
    openFile(nextPath);
    focusEditor();
  }

  function closeFile(closedPath) {
    const next = openFiles.filter((file) => file !== closedPath);
    if (!next.length) return;
    if (path === closedPath) setPath(next[Math.max(0, openFiles.indexOf(closedPath) - 1)]);
    setOpenFiles(next);
  }

  function showSidebar(name, focus = false) {
    setDockExpanded(false);
    setSidebar(name);
    setSidebarOpen(true);
    if (name === 'discussion') setOpenDiscussion(true);
    if (focus) globalThis.requestAnimationFrame(() => sidebarTabs.current?.focus());
  }

  function selectTool(name) {
    setTool(name);
    setDockOpen(true);
    if (name === 'http' || name === 'terminal') setLoadedTools((previous) => ({ ...previous, practice: true }));
    if (name === 'browser') setLoadedTools((previous) => ({ ...previous, browser: true }));
  }

  function showSubmissions() {
    selectTool('submissions');
    globalThis.requestAnimationFrame(() => workbenchToggle.current?.focus());
  }

  return (
    <section className="workspace" aria-labelledby="workspace-title" onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'p' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        if (!filePicker.current.open) showFilePicker();
      }
    }}>
      <FilePicker dialog={filePicker} files={project.files} onChoose={chooseFile} />
      <header className="workspace-header">
        <button type="button" className="workspace-back workspace-button" onClick={onClose} aria-label="Back to challenges">
          <span aria-hidden="true">←</span><span className="workspace-back-label">Challenges</span>
        </button>
        <div className="min-w-0">
          <h1 id="workspace-title">{project.title}</h1>
          <p className="workspace-meta">{project.points} {project.points === 1 ? 'point' : 'points'}</p>
        </div>
        <div className="workspace-actions">
          <details className="workspace-options" ref={options} onKeyDown={(event) => {
            if (event.key === 'Escape' && options.current.open) {
              event.preventDefault();
              options.current.open = false;
              options.current.querySelector('summary')?.focus();
            }
          }}>
            <summary className="workspace-button" aria-label="Workspace options" title="Workspace options">•••</summary>
            <div className="workspace-options-items">
              <button type="button" onClick={() => { options.current.open = false; showSidebar('report', true); }}>Write report</button>
              <a href={`/api/projects/${project.slug}/starter.zip`} download onClick={() => { options.current.open = false; }}>Download starter ZIP</a>
              <button type="button" disabled={!changed.size && !draft.report} onClick={() => {
                options.current.open = false;
                options.current.querySelector('summary')?.focus();
                reset();
              }}>Discard draft</button>
            </div>
          </details>
          <button className="workspace-submit" type="button" onClick={submit} disabled={busy}>
            {busy ? 'Grading…' : 'Submit solution'}
          </button>
        </div>
      </header>
      {(error || !draftSaved) && <p className="workspace-alert" role={error ? 'alert' : 'status'}>
        {error || 'Draft could not save on this device. Keep this tab open to retain your edits.'}
      </p>}
      <div className="workspace-frame" data-expanded={dockExpanded && dockOpen}>
        <nav className="workspace-compact-nav" aria-label="Project navigation">
          <button className="workspace-button" type="button" ref={compactFiles}
            aria-controls="workspace-sidebar" aria-expanded={sidebarOpen && sidebar === 'files'}
            onClick={() => showSidebar('files', true)}>Explorer</button>
          <button className="workspace-button" type="button" aria-controls="workspace-sidebar"
            aria-expanded={sidebarOpen && sidebar !== 'files'} onClick={() => showSidebar('brief', true)}>Brief</button>
        </nav>
        <div className="workspace-stage" data-sidebar-open={sidebarOpen} data-sidebar={sidebar}>
          <aside className="workspace-sidebar" id="workspace-sidebar" aria-label="Project">
            <nav className="workspace-sidebar-nav" aria-label="Project panels" tabIndex={-1} ref={sidebarTabs}>
              <button className="workspace-tab" type="button" aria-pressed={sidebar === 'files'}
                onClick={() => showSidebar('files')}>Explorer</button>
              <button className="workspace-tab" type="button" aria-pressed={sidebar !== 'files'}
                onClick={() => showSidebar('brief')}>Brief</button>
              <button className="workspace-button workspace-sidebar-close" type="button" aria-label="Back to editor"
                onClick={() => { setSidebarOpen(false); focusEditor(); }}>×</button>
            </nav>
            <div className="workspace-sidebar-content">
              <div hidden={sidebar !== 'files'}>
                <ProjectFiles files={project.files} selected={path} changed={changed} onOpen={openFile} />
              </div>
              <section className="workspace-brief" hidden={sidebar !== 'brief'} aria-labelledby="challenge-brief">
                <h2 id="challenge-brief">Challenge brief</h2>
                <TaskBrief text={project.requirements} title={project.title} />
                <div className="workspace-brief-actions">
                  <button className="workspace-button" type="button" onClick={() => showSidebar('report', true)}>Write report</button>
                  <button className="workspace-button" type="button" onClick={() => showSidebar('discussion', true)}>Discussion</button>
                </div>
              </section>
              <section className="workspace-brief" hidden={sidebar !== 'report'} aria-labelledby="report-heading">
                <button type="button" className="workspace-button" onClick={() => showSidebar('brief', true)}>← Brief</button>
                <h2 id="report-heading"><label htmlFor="solution-report">Solution report</label></h2>
                <p id="solution-report-hint">Optional. Describe the bugs, your fixes and any further improvements.</p>
                <textarea className="w-full resize-y rounded border border-neutral-400 bg-white p-2 text-sm" rows={9} maxLength={20_000}
                  id="solution-report" aria-describedby="solution-report-hint" value={draft.report}
                  onChange={(event) => setDraft((previous) => ({ ...previous, report: event.target.value }))} />
              </section>
              {openDiscussion && <div className="workspace-brief" hidden={sidebar !== 'discussion'}>
                <button type="button" className="workspace-button" onClick={() => showSidebar('brief', true)}>← Brief</button>
                <ProjectDiscussion slug={project.slug} />
              </div>}
            </div>
          </aside>
          <section className="workspace-editor" aria-label="Code editor" tabIndex={-1} ref={editorRegion}>
            <div className="workspace-editor-bar">
              <ul className="workspace-file-tabs" aria-label="Open files">
                {openFiles.map((file) => (
                  <li key={file} data-current={file === path}>
                    <button type="button" aria-pressed={file === path} title={file}
                      aria-label={changed.has(file) ? `${file}, modified` : file}
                      className="workspace-file-name" onClick={() => setPath(file)}>
                      {file.split('/').at(-1)}{changed.has(file) && <span className="workspace-modified" aria-hidden="true" />}
                    </button>
                    {openFiles.length > 1 && <button type="button" aria-label={`Close ${file}`} className="workspace-file-close"
                      onClick={() => closeFile(file)}>×</button>}
                  </li>
                ))}
              </ul>
              <button type="button" className="workspace-open-file" title="Open file (Ctrl or ⌘ + P)"
                aria-keyshortcuts="Control+P Meta+P" aria-haspopup="dialog" onClick={showFilePicker}>Open file</button>
            </div>
            {path.includes('/') && <div className="workspace-file-path" title={path}>{path}</div>}
            <EditorBoundary key={editorRevision} path={path} content={current?.content ?? ''} onChange={updateFile} />
          </section>
        </div>
        <section className="workspace-workbench" aria-label="Workbench" data-open={dockOpen}>
          <div className="workspace-workbench-bar">
            <button type="button" className="workspace-button workspace-workbench-toggle" ref={workbenchToggle}
              aria-expanded={dockOpen} aria-controls="workbench-content" onClick={() => {
                if (dockOpen) { setDockOpen(false); setDockExpanded(false); }
                else selectTool(tool);
              }}>
              <span aria-hidden="true" className="workspace-dock-mark" />Workbench
              <span aria-hidden="true" className="workspace-chevron" />
            </button>
            <span className="workspace-draft-status" role="status">{draftSaved ? 'Draft saved' : 'Draft unsaved'}</span>
            {latest && !dockOpen && <button type="button" className="workspace-button workspace-latest"
              onClick={showSubmissions} aria-label={'Latest submission ' + labels[latest.status]}>{labels[latest.status]}</button>}
            {dockOpen && <button className="workspace-button workspace-expand" type="button" aria-pressed={dockExpanded}
              onClick={() => setDockExpanded((open) => !open)}>{dockExpanded ? 'Restore editor' : 'Expand panel'}</button>}
          </div>
          <div className="workspace-workbench-content" id="workbench-content" hidden={!dockOpen}>
            <nav className="workspace-tools" aria-label="Workbench tools">
              {Object.entries(tools).filter(([name]) => hasHtml || name !== 'browser').map(([name, label]) => (
                <button className="workspace-tab" key={name} type="button" aria-pressed={tool === name}
                  onClick={() => selectTool(name)}>{label}</button>
              ))}
            </nav>
            <div className="workspace-workbench-body">
              {loadedTools.practice && <div hidden={tool !== 'http' && tool !== 'terminal'}>
                <PracticePanel slug={project.slug} files={draft.files} terminal={tool === 'terminal'} />
              </div>}
              {loadedTools.browser && <div hidden={tool !== 'browser'}>
                <BrowserPreview slug={project.slug} files={draft.files} />
              </div>}
              <div hidden={tool !== 'submissions'}>
                <SubmissionResults attempts={attempts} selectedId={selectedId} result={result} error={resultError}
                  onSelect={(id) => { setResult(null); setResultError(''); setSelectedId(id); }}
                  onRetry={() => setRetry((count) => count + 1)} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}

function FilePicker({ dialog, files, onChoose }) {
  const [query, setQuery] = useState('');
  const filter = query.trim().toLowerCase();
  const matches = files.filter(({ path }) => path.toLowerCase().includes(filter));

  function navigate(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.current.close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const controls = [...event.currentTarget.querySelectorAll('input, ul button')];
    const index = controls.indexOf(event.target);
    if (index < 0 || controls.length < 2) return;
    event.preventDefault();
    controls[Math.max(0, Math.min(controls.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  }

  return (
    <dialog className="workspace-picker" aria-labelledby="file-picker-title" ref={dialog}
      onKeyDown={navigate} onClose={() => setQuery('')}>
      <div className="workspace-picker-header">
        <h2 id="file-picker-title">Open file</h2>
        <button className="workspace-button" type="button" aria-label="Close file picker" onClick={() => dialog.current.close()}>×</button>
      </div>
      <input type="search" aria-label="Search project files" placeholder="Type a filename or path"
        value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key !== 'Enter' || !matches.length || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onChoose(matches[0].path);
        }} />
      {matches.length > 0 ? <ul>
        {matches.map(({ path }) => <li key={path}><button type="button" onClick={() => onChoose(path)}>{path}</button></li>)}
      </ul> : <p role="status">No matching files.</p>}
    </dialog>
  );
}

function SubmissionResults({ attempts, selectedId, result, error, onSelect, onRetry }) {
  return (
    <section aria-labelledby="submission-results">
      <div className="workspace-result-heading">
        <h2 id="submission-results">Submission results</h2>
        {attempts.length > 0 && <label>Attempt
          <select value={selectedId ?? ''} onChange={(event) => onSelect(event.target.value)}>
            {attempts.map((attempt, index) => <option key={attempt.id} value={attempt.id}>
              {attempt.createdAt ? new Date(attempt.createdAt).toLocaleString() : 'Latest'} · {labels[attempt.status]}{index === 0 ? ' (latest)' : ''}
            </option>)}
          </select>
        </label>}
      </div>
      {!attempts.length && <p className="workspace-empty">Submit your solution to see how it scores.</p>}
      {error && <div className="mt-3"><p role="alert">{error}</p>
        <button className="workspace-button mt-2" type="button" onClick={onRetry}>Retry status</button>
      </div>}
      {selectedId && !result && !error && <p className="mt-3" role="status">Loading result…</p>}
      {result?.id === selectedId && result && (
        <div className="workspace-result">
          <div className="workspace-result-summary">
            <p className="font-semibold" role="status">{labels[result.status]}</p>
            {active(result.status) && <p>Waiting for sandbox results.</p>}
            {result.status === 'error' && <p>The run could not finish. You can submit again.</p>}
            {!active(result.status) && <p className="font-semibold">{result.points} total points</p>}
          </div>
          {result.checks.length > 0 && <ol className="workspace-checks">
            {result.checks.map((passed, index) => <li key={index}><span>Check {index + 1}</span>
              <span>{passed ? '✓ Passed' : '× Failed'}</span></li>)}
          </ol>}
          {result.reportStatus === 'graded' ? (
            <p className="workspace-result-report" role="status">{result.codePoints} code points · Report score {result.reportScore}/100 · +{result.reportBonus} bonus points</p>
          ) : result.reportSaved && <p className="workspace-result-report" role="status">{reportLabels[result.reportStatus]}</p>}
        </div>
      )}
    </section>
  );
}
