import { useEffect, useRef, useState } from 'react';
import { requestJson as request } from './api.js';
import ReportGrades from './ReportGrades.jsx';
import TaskBrief from './TaskBrief.jsx';

const pageSize = 25;
const button = 'rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';
const field = 'mt-1 w-full rounded border border-neutral-400 p-2';

const statuses = {
  validating: '◷ Validating',
  pending_review: '→ Ready for review',
  published: '✓ Published',
  rejected: '× Rejected',
  invalid: '× Validation failed',
};

/** @param {{ admin?: boolean, onPublished?: () => void, onOpen?: (slug: string) => void, onSignIn?: (slug: string) => void }} props */
export default function Projects({ admin = false, onPublished, onOpen, onSignIn }) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const endpoint = admin ? '/api/admin/projects' : '/api/projects';
  const nextOffset = result?.nextOffset ?? null;

  useEffect(() => {
    const controller = new AbortController();
    const query = `offset=${offset}${admin && filter ? `&status=${encodeURIComponent(filter)}` : ''}`;
    request(`${endpoint}?${query}`, { signal: controller.signal })
      .then((page) => { if (!controller.signal.aborted) setResult(page); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [admin, endpoint, filter, offset, revision]);

  function changePage(next) {
    setResult(null);
    setError('');
    setSelected(null);
    setOffset(next);
    setRevision((current) => current + 1);
  }

  if (selected) {
    return <ProjectReview key={selected} slug={selected} onClose={() => setSelected(null)}
      onGradeChanged={onPublished} onDecision={(status) => {
        setNotice(status === 'published' ? 'Challenge published.' : 'Challenge rejected.');
        changePage(offset);
        if (status === 'published') onPublished?.();
      }} />;
  }

  return (
    <section className="portal-page" aria-labelledby="projects-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {admin && <p className="mb-2 text-sm font-semibold text-neutral-600">Superadmin</p>}
          <h1 className="portal-title" id="projects-heading">{admin ? 'Challenge review' : 'Challenges'}</h1>
          <p className="mt-2 text-neutral-700">{admin
            ? 'Review agent submissions and publish challenges that pass validation.'
            : 'Choose a Node.js project, fix its bugs and submit your solution.'}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {admin && <label className="text-sm font-medium">Filter by status
            <select className={field} value={filter} onChange={(event) => { setFilter(event.target.value); changePage(0); }}>
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
          <button className={button} type="button" onClick={() => changePage(offset)}>Refresh</button>
        </div>
      </div>
      {notice && <p className="portal-panel mt-4" role="status">{notice}</p>}
      {error ? <p className="portal-panel mt-6" role="alert">{error} Use Refresh to retry.</p> : !result ? (
        <p className="portal-panel mt-6" role="status">Loading challenges…</p>
      ) : !result.projects.length ? (
        <p className="portal-panel mt-6 text-neutral-700">{filter ? 'No challenges match this status.'
          : admin ? 'Agent submissions will appear in this queue.' : 'No challenges have been published yet.'}</p>
      ) : (
        <ul className="mt-6 divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-300 bg-white">
          {result.projects.map((project) => (
            <li key={project.id} className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
              <div className="min-w-0">
                <h2 className="break-words text-lg font-semibold">{project.title}</h2>
                <p className="mt-1 break-words text-neutral-700">{project.summary}</p>
                <p className="mt-2 text-sm text-neutral-700"><span className="capitalize">{project.difficulty}</span> · Node.js · {project.points} points</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                {admin && <span className="rounded-full bg-neutral-100 px-3 py-1 text-sm font-medium">{statuses[project.status]}</span>}
                {project.solved && <span className="text-sm font-medium">✓ Solved</span>}
                <button className={button} type="button" aria-label={`${admin ? project.status === 'invalid' ? 'Inspect validation for' : 'Review' : onOpen ? 'Open' : 'Sign in to open'} ${project.title}`}
                  onClick={() => {
                    if (admin) { setNotice(''); setSelected(project.slug); }
                    else if (onOpen) onOpen(project.slug);
                    else onSignIn?.(project.slug);
                  }}>{admin ? project.status === 'invalid' ? 'Inspect failure' : 'Review' : onOpen ? 'Open challenge' : 'Sign in to open'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(offset > 0 || nextOffset !== null) && (
        <nav className="mt-4 flex gap-3" aria-label={admin ? 'Review pages' : 'Challenge pages'}>
          <button className={button} type="button" disabled={!offset} onClick={() => changePage(offset - pageSize)}>Previous</button>
          <button className={button} type="button" disabled={nextOffset === null} onClick={() => changePage(nextOffset)}>Next</button>
        </nav>
      )}
    </section>
  );
}

/** @param {{ slug: string, onClose: () => void, onDecision: (status: string) => void, onGradeChanged?: () => void }} props */
function ProjectReview({ slug, onClose, onDecision, onGradeChanged }) {
  const [detail, setDetail] = useState(null);
  const [filePath, setFilePath] = useState(null);
  const [decision, setDecision] = useState('published');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [showReports, setShowReports] = useState(false);
  const [revision, setRevision] = useState(0);
  const back = useRef(null);
  const path = `/api/admin/projects/${slug}`;

  useEffect(() => { back.current?.focus(); }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const project = await request(path, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setDetail(project);
          if (project.status === 'validating') timer = setTimeout(refresh, 5000);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, revision]);

  function refreshDetail() {
    setError('');
    setRevision((value) => value + 1);
  }

  async function revalidate() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const updated = await request(`${path}/retry-validation`, { data: { revision: detail.revision } });
      setDetail((previous) => ({ ...previous, ...updated, checks: null, reviewReason: null }));
      refreshDetail();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    if (decision === 'rejected' && !globalThis.confirm('Reject this challenge and send the reason to its submitter?')) return;
    const fields = new FormData(event.currentTarget);
    const data = decision === 'published'
      ? { status: decision, points: Number(fields.get('points')), revision: detail.revision }
      : { status: decision, reason: fields.get('reason'), revision: detail.revision };
    setPending(true);
    setError('');
    try {
      await request(`${path}/decision`, { data });
      onDecision(decision);
    } catch (failure) {
      setError(failure.status === 409 ? 'This challenge changed. Refresh the review before making a decision.' : failure.message);
    } finally {
      setPending(false);
    }
  }

  const file = detail?.files.find(({ path }) => path === filePath)
    ?? detail?.files.find(({ path }) => path === detail.entry)
    ?? detail?.files[0];

  return (
    <section className="portal-page" aria-label="Selected challenge">
      <div className="flex flex-wrap justify-between gap-3">
        <button ref={back} className={button} type="button" onClick={onClose} disabled={pending}>← Challenge review</button>
        {detail && <button className={button} type="button" onClick={refreshDetail} disabled={pending}>Refresh review</button>}
      </div>
      {!detail ? (error
        ? <div className="portal-panel mt-4">
          <p role="alert">{error}</p>
          <button className={`${button} mt-3`} type="button" onClick={refreshDetail}>Retry</button>
        </div>
        : <p role="status" className="mt-3">Loading challenge…</p>) : (
        <>
          <h1 className="portal-title mt-5 break-words">{detail.title}</h1>
          <p className="mt-2 text-neutral-700">{statuses[detail.status]} · Revision {detail.revision}</p>
          {error && <p className="portal-panel mt-4" role="alert">{error}</p>}
          {detail.status === 'invalid' && (
            <section className="portal-panel mt-5" aria-labelledby="failed-review-heading">
              <h2 id="failed-review-heading" className="text-lg font-semibold">Resolve validation before publishing</h2>
              <p className="mt-2 break-words text-neutral-700">{detail.reviewReason
                ?? 'This run recorded a failed check without a reason. Retry validation to run the current bundle again.'}</p>
              <button type="button" className="portal-primary mt-4" onClick={revalidate} disabled={pending}>
                {pending ? 'Queueing validation…' : 'Retry validation'}
              </button>
            </section>
          )}
          {detail.status === 'validating' && (
            <p className="portal-panel mt-5" role="status">Validation is queued or running. This review updates automatically.</p>
          )}
          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <div className="min-w-0 space-y-4">
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Requirements</h2>
                <div className="mt-2"><TaskBrief text={detail.requirements} title={detail.title} /></div>
              </section>
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Original source</h2>
                <p className="mt-2 break-words text-sm text-neutral-700">Entry file <code>{detail.entry}</code></p>
                <label className="mt-3 block text-sm font-medium">File
                  <select className={field} value={file?.path ?? ''} onChange={(event) => setFilePath(event.target.value)}>
                    {detail.files.map((entry) => <option key={entry.path} value={entry.path}>{entry.path}</option>)}
                  </select>
                </label>
                <pre className="mt-3 max-h-96 overflow-auto rounded bg-neutral-100 p-3 text-sm"
                  tabIndex={0} aria-label="Original file contents">{file?.content}</pre>
              </section>
            </div>
            <aside className="min-w-0 space-y-4" aria-label="Validation and decision">
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Sandbox validation</h2>
                <dl className="mt-3 grid gap-3 text-sm">
                  <div><dt>Tests detect bugs in original</dt><dd className="font-semibold">{checkStatus(detail.checks?.check_original, detail.status)}</dd></div>
                  <div><dt>Reference solution passes tests</dt><dd className="font-semibold">{checkStatus(detail.checks?.check_solution, detail.status)}</dd></div>
                </dl>
              </section>
              {detail.status === 'rejected' && detail.reviewReason && (
                <section className="portal-panel">
                  <h2 className="text-lg font-semibold">Rejection reason</h2>
                  <p className="mt-2 whitespace-pre-wrap break-words">{detail.reviewReason}</p>
                </section>
              )}
              {detail.status === 'pending_review' && (
                <form key={detail.revision} className="portal-panel grid gap-3" onSubmit={submit} aria-busy={pending}>
                  <h2 className="text-lg font-semibold">Review decision</h2>
                  {decision === 'published' ? (
                    <label className="text-sm font-medium">Challenge points
                      <input className={field} type="number" name="points" min="1" max="10000" defaultValue={detail.points} required disabled={pending} />
                    </label>
                  ) : (
                    <label className="text-sm font-medium">Reason for the author
                      <textarea className={field} name="reason" rows={4} maxLength={1000} required disabled={pending} />
                    </label>
                  )}
                  <button type="submit" className="portal-primary" disabled={pending}>
                    {pending ? 'Saving…' : decision === 'published' ? 'Approve and publish' : 'Confirm rejection'}
                  </button>
                  <button type="button" className={button} disabled={pending}
                    onClick={() => setDecision(decision === 'published' ? 'rejected' : 'published')}>
                    {decision === 'published' ? 'Reject with reason' : 'Cancel rejection'}
                  </button>
                </form>
              )}
            </aside>
          </div>
          {detail.status === 'published' && (
            <div className="mt-4">
              <button className={button} type="button" aria-expanded={showReports} onClick={() => setShowReports(!showReports)}>
                {showReports ? 'Hide report grades' : 'View report grades'}
              </button>
              {showReports && <ReportGrades slug={slug} onChanged={onGradeChanged} />}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function checkStatus(value, status) {
  if (value === true) return '✓ Passed';
  if (value === false) return '× Failed';
  return status === 'invalid' ? '— No result' : '◷ Waiting';
}
