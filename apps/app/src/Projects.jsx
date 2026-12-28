import { useEffect, useState } from 'react';
import { requestJson as request } from './api.js';
import ReportGrades from './ReportGrades.jsx';

const pageSize = 25;
const button = 'rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';
const field = 'mt-1 w-full rounded border border-neutral-400 p-2';

const statuses = {
  validating: 'Validating',
  pending_review: 'Ready for review',
  published: 'Published',
  rejected: 'Rejected',
  invalid: 'Validation failed',
};

/** @param {{ admin?: boolean, onPublished?: () => void, onOpen?: (slug: string) => void }} props */
export default function Projects({ admin = false, onPublished, onOpen }) {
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
      .then(setResult)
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

  return (
    <section className="mx-auto mb-16 max-w-4xl px-6" aria-labelledby={admin ? 'review-heading' : 'catalog-heading'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold" id={admin ? 'review-heading' : 'catalog-heading'}>{admin ? 'Project review' : 'Challenges'}</h2>
        <button className={button} type="button" onClick={() => changePage(offset)}>Refresh</button>
      </div>
      {notice && <p className="mt-3" role="status">{notice}</p>}
      {error ? <p className="mt-4" role="alert">{error}</p> : !result ? (
        <p className="mt-4" role="status">Loading projects…</p>
      ) : !result.projects.length ? (
        <p className="mt-4 text-neutral-700">{admin ? 'No submitted projects on this page.' : 'No challenges have been published yet.'}</p>
      ) : (
        <ul className={admin ? 'mt-4 divide-y divide-neutral-300 border-y border-neutral-300' : 'mt-4 grid gap-4 sm:grid-cols-2'}>
          {result.projects.map((project) => (
            <li key={project.id} className={admin ? 'py-4' : 'rounded border border-neutral-300 p-4'}>
              <h3 className="break-words text-lg font-semibold">{project.title}</h3>
              <p className="mt-1 break-words text-neutral-700">{project.summary}</p>
              <p className="mt-2 text-sm capitalize">{project.difficulty} · Node.js · {project.points} points</p>
              {onOpen && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button className={button} type="button" onClick={() => onOpen(project.slug)}>Open challenge</button>
                  {project.solved && <span>✓ Solved</span>}
                </div>
              )}
              {admin && (
                <div className="mt-3 flex items-center gap-3">
                  <span>{statuses[project.status]}</span>
                  <button className={button} type="button" onClick={() => { setNotice(''); setSelected(project.slug); }}>Review</button>
                </div>
              )}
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
      {selected && <ProjectReview key={selected} slug={selected} onClose={() => setSelected(null)} onGradeChanged={onPublished} onDecision={(status) => {
        setNotice(status === 'published' ? 'Project published.' : 'Project rejected.');
        changePage(offset);
        if (status === 'published') onPublished?.();
      }} />}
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
  const path = `/api/admin/projects/${slug}`;

  useEffect(() => {
    const controller = new AbortController();
    request(path, { signal: controller.signal }).then(setDetail)
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const data = decision === 'published'
      ? { status: decision, points: Number(fields.get('points')) }
      : { status: decision, reason: fields.get('reason') };
    setPending(true);
    setError('');
    try {
      await request(`${path}/decision`, { data });
      onDecision(decision);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-6 rounded border border-neutral-300 p-4" aria-label="Selected project">
      <button className={button} type="button" onClick={onClose}>Close review</button>
      {error && <p role="alert" className="mt-3">{error}</p>}
      {!detail ? (!error && <p role="status" className="mt-3">Loading project…</p>) : (
        <>
          <h3 className="mt-4 break-words text-xl font-semibold">{detail.title}</h3>
          <p className="mt-1">{statuses[detail.status]}</p>
          <ul className="mt-3 list-inside list-disc">
            <li>Original detects a bug: {checkStatus(detail.checks?.check_original)}</li>
            <li>Reference passes tests: {checkStatus(detail.checks?.check_solution)}</li>
          </ul>
          {detail.reviewReason && <p className="mt-3 break-words">{detail.reviewReason}</p>}
          <h4 className="mt-4 font-semibold">Requirements</h4>
          <p className="mt-2 whitespace-pre-wrap break-words">{detail.requirements}</p>
          <p className="mt-4 break-words">Entry: <code>{detail.entry}</code></p>
          <label className="mt-3 block">Original file
            <select className={field} value={fileIndex} onChange={(event) => setFileIndex(Number(event.target.value))}>
              {detail.files.map((file, index) => <option key={file.path} value={index}>{file.path}</option>)}
            </select>
          </label>
          <pre className="mt-3 max-h-96 overflow-auto rounded bg-neutral-100 p-3 text-sm" tabIndex={0}>{detail.files[fileIndex]?.content}</pre>
          {detail.status === 'pending_review' && (
            <form className="mt-5 grid max-w-md gap-3" onSubmit={submit}>
              <label>Decision
                <select className={field} value={decision} onChange={(event) => setDecision(event.target.value)} disabled={pending}>
                  <option value="published">Approve and publish</option><option value="rejected">Reject</option>
                </select>
              </label>
              {decision === 'published' ? (
                <label>Points<input className={field} type="number" name="points" min="1" max="10000" defaultValue={detail.points} required disabled={pending} /></label>
              ) : (
                <label>Reason<textarea className={field} name="reason" maxLength={1000} required disabled={pending} /></label>
              )}
              <button type="submit" className="rounded bg-black px-4 py-2 text-white disabled:opacity-50" disabled={pending}>
                {pending ? 'Saving…' : decision === 'published' ? 'Publish project' : 'Reject project'}
              </button>
            </form>
          )}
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
  return value === true ? 'Passed' : value === false ? 'Failed' : 'Waiting';
}
