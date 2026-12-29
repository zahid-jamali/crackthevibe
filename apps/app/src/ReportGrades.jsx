import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const button = 'rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 disabled:opacity-50';
const field = 'block w-full rounded border border-neutral-400 p-2';

/** @param {{ slug: string, onChanged: () => void }} props */
export default function ReportGrades({ slug, onChanged }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const next = page?.nextOffset ?? null;

  useEffect(() => {
    const controller = new AbortController();
    requestJson(`/api/admin/projects/${slug}/report-grades?offset=${offset}`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setPage(result); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [slug, offset, revision]);

  function load(value) {
    setOffset(value);
    setPage(null);
    setError('');
    setRevision((count) => count + 1);
  }

  return (
    <section className="portal-panel mt-4" aria-label="Report grades">
      <h2 className="text-lg font-semibold">Report grades</h2>
      {error ? (
        <><p role="alert" className="mt-2">{error}</p><button className={button} type="button" onClick={() => load(offset)}>Retry</button></>
      ) : !page ? <p className="mt-2" role="status">Loading reports…</p>
        : !page.reports.length ? <p className="mt-2">No eligible reports yet.</p> : (
          <ul className="mt-2 divide-y divide-neutral-300">
            {page.reports.map((report) => <ReportGrade key={report.id} report={report} onChanged={onChanged} />)}
          </ul>
        )}
      {(offset > 0 || next !== null) && (
        <nav className="mt-3 flex gap-3" aria-label="Report grade pages">
          <button className={button} type="button" disabled={!offset} onClick={() => load(offset - 25)}>Previous</button>
          <button className={button} type="button" disabled={next === null} onClick={() => load(next)}>Next</button>
        </nav>
      )}
    </section>
  );
}

function ReportGrade({ report, onChanged }) {
  const [grade, setGrade] = useState(report);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function override(event) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    setError('');
    try {
      const updated = await requestJson(`/api/admin/report-grades/${grade.id}/override`, {
        data: { score: Number(values.get('score')), reason: values.get('reason') },
      });
      setGrade({ ...grade, ...updated, status: 'graded' });
      setMessage('Score override saved.');
      onChanged?.();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <li className="py-3">
      <details>
        <summary className="cursor-pointer break-words py-1 font-medium">
          {grade.status === 'graded' ? `Score ${grade.score}/100 · +${grade.bonusPoints} bonus points` : `Report grading ${grade.status}`}
        </summary>
        <p className="mt-2 whitespace-pre-wrap break-words">{grade.report}</p>
        {(grade.status === 'graded' || grade.status === 'error') && (
          <form className="mt-3 grid max-w-md gap-2" onSubmit={override}>
            <label>Override score<input className={field} name="score" type="number" min="0" max="100" defaultValue={grade.score ?? ''} required /></label>
            <label>Reason<textarea className={field} name="reason" maxLength={1000} required /></label>
            <button className="portal-primary justify-self-start" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save override'}</button>
            {error && <p role="alert">{error}</p>}
            {message && <p role="status">{message}</p>}
          </form>
        )}
      </details>
    </li>
  );
}
