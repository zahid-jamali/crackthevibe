import { useEffect, useRef, useState } from 'react';
import { requestJson as request } from './api.js';
import ReportGrades from './ReportGrades.jsx';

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
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const endpoint = admin ? '/api/admin/projects' : '/api/projects';
  const nextOffset = result?.nextOffset ?? null;

  useEffect(() => {
    const controller = new AbortController();
    request(`${endpoint}?offset=${offset}`, { signal: controller.signal })
      .then((page) => { if (!controller.signal.aborted) setResult(page); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [endpoint, offset, revision]);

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
        <button className={button} type="button" onClick={() => changePage(offset)}>Refresh</button>
      </div>
      {notice && <p className="portal-panel mt-4" role="status">{notice}</p>}
      {error ? <p className="portal-panel mt-6" role="alert">{error} Use Refresh to retry.</p> : !result ? (
        <p className="portal-panel mt-6" role="status">Loading challenges…</p>
      ) : !result.projects.length ? (
        <p className="portal-panel mt-6 text-neutral-700">{admin ? 'Agent submissions will appear in this queue.' : 'No challenges have been published yet.'}</p>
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
                <button className={button} type="button" aria-label={`${admin ? 'Review' : onOpen ? 'Open' : 'Sign in to open'} ${project.title}`}
                  onClick={() => {
                    if (admin) { setNotice(''); setSelected(project.slug); }
                    else if (onOpen) onOpen(project.slug);
                    else onSignIn?.(project.slug);
                  }}>{admin ? 'Review' : onOpen ? 'Open challenge' : 'Sign in to open'}</button>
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
  const [fileIndex, setFileIndex] = useState(0);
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
    request(path, { signal: controller.signal })
      .then((project) => {
        if (!controller.signal.aborted) {
          setDetail(project);
          setFileIndex(Math.max(0, project.files.findIndex(({ path }) => path === project.entry)));
        }
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, revision]);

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
      setError(failure.status === 409 ? 'This challenge changed. Return to the queue and reopen the review.' : failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="portal-page" aria-label="Selected challenge">
      <button ref={back} className={button} type="button" onClick={onClose} disabled={pending}>← Challenge review</button>
      {!detail ? (error
        ? <div className="portal-panel mt-4">
          <p role="alert">{error}</p>
          <button className={`${button} mt-3`} type="button" onClick={() => { setError(''); setRevision((value) => value + 1); }}>Retry</button>
        </div>
        : <p role="status" className="mt-3">Loading challenge…</p>) : (
        <>
          <h1 className="portal-title mt-5 break-words">{detail.title}</h1>
          <p className="mt-2 text-neutral-700">{statuses[detail.status]} · Revision {detail.revision}</p>
          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <div className="min-w-0 space-y-4">
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Requirements</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-neutral-700">{detail.requirements}</p>
              </section>
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Original source</h2>
                <p className="mt-2 break-words text-sm text-neutral-700">Entry file <code>{detail.entry}</code></p>
                <label className="mt-3 block text-sm font-medium">File
                  <select className={field} value={fileIndex} onChange={(event) => setFileIndex(Number(event.target.value))}>
                    {detail.files.map((file, index) => <option key={file.path} value={index}>{file.path}</option>)}
                  </select>
                </label>
                <pre className="mt-3 max-h-96 overflow-auto rounded bg-neutral-100 p-3 text-sm"
                  tabIndex={0} aria-label="Original file contents">{detail.files[fileIndex]?.content}</pre>
              </section>
            </div>
            <aside className="min-w-0 space-y-4" aria-label="Validation and decision">
              <section className="portal-panel">
                <h2 className="text-lg font-semibold">Sandbox validation</h2>
                <dl className="mt-3 grid gap-3 text-sm">
                  <div><dt>Tests detect bugs in original</dt><dd className="font-semibold">{checkStatus(detail.checks?.check_original)}</dd></div>
                  <div><dt>Reference solution passes tests</dt><dd className="font-semibold">{checkStatus(detail.checks?.check_solution)}</dd></div>
                </dl>
              </section>
              {detail.reviewReason && (
                <section className="portal-panel">
                  <h2 className="text-lg font-semibold">Rejection reason</h2>
                  <p className="mt-2 whitespace-pre-wrap break-words">{detail.reviewReason}</p>
                </section>
              )}
              {detail.status === 'pending_review' && (
                <form className="portal-panel grid gap-3" onSubmit={submit} aria-busy={pending}>
                  <h2 className="text-lg font-semibold">Review decision</h2>
                  <label className="text-sm font-medium">Outcome
                    <select className={field} value={decision} onChange={(event) => setDecision(event.target.value)} disabled={pending}>
                      <option value="published">Approve and publish</option><option value="rejected">Reject</option>
                    </select>
                  </label>
                  {decision === 'published' ? (
                    <label className="text-sm font-medium">Challenge points
                      <input className={field} type="number" name="points" min="1" max="10000" defaultValue={detail.points} required disabled={pending} />
                    </label>
                  ) : (
                    <label className="text-sm font-medium">Reason for the author
                      <textarea className={field} name="reason" rows={4} maxLength={1000} required disabled={pending} />
                    </label>
                  )}
                  {error && <p role="alert" className="text-sm">{error}</p>}
                  <button type="submit" className="portal-primary" disabled={pending}>
                    {pending ? 'Saving…' : decision === 'published' ? 'Publish challenge' : 'Reject challenge'}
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

function checkStatus(value) {
  return value === true ? '✓ Passed' : value === false ? '× Failed' : '◷ Waiting';
}
