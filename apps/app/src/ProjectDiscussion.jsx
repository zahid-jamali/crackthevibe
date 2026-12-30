import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const button = 'rounded border border-neutral-400 px-3 py-2 text-sm focus-visible:outline-2 disabled:opacity-50';

/** @param {{slug?: string, admin?: boolean}} props */
export default function ProjectDiscussion({ slug, admin = false }) {
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [text, setText] = useState('');
  const endpoint = admin ? '/api/admin/comments' : `/api/projects/${slug}/comments`;
  const next = page?.nextOffset ?? null;

  useEffect(() => {
    const controller = new AbortController();
    requestJson(`${endpoint}?offset=${offset}`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setPage(result); })
      .catch((failure) => { if (!controller.signal.aborted) setLoadError(failure.message); });
    return () => controller.abort();
  }, [endpoint, offset, version]);

  function load(value) {
    setOffset(value);
    setPage(null);
    setLoadError('');
    setVersion((current) => current + 1);
  }

  async function post(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await requestJson(endpoint, { data: { body: text } });
      setText('');
      load(0);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  async function hide(id) {
    if (pending || !globalThis.confirm('Hide this comment from the learner discussion?')) return;
    setPending(true);
    setError('');
    try {
      await requestJson(`${endpoint}/${id}/hide`, { data: {} });
      load(offset);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className={admin ? 'portal-page' : undefined} aria-labelledby="discussion-heading">
      <div className="flex items-center justify-between gap-3">
        {admin ? <h1 id="discussion-heading" className="portal-title">Discussion moderation</h1>
          : <h2 id="discussion-heading" className="text-sm font-semibold">Challenge discussion</h2>}
        <button type="button" className={button} onClick={() => load(offset)}>Refresh</button>
      </div>
      {!admin && (
        <form onSubmit={post} className="mt-2 space-y-2">
          <label className="block text-sm font-medium">Public comment
            <textarea className="mt-1 block w-full rounded border border-neutral-400 p-2 text-sm" required rows={3}
              value={text} maxLength={1500} onChange={(event) => setText(event.target.value)}
              aria-describedby="discussion-comment-help" />
          </label>
          <p id="discussion-comment-help" className="text-xs text-neutral-700">Share observations or questions. Keep full solutions out of the discussion.</p>
          <button type="submit" disabled={pending || !text.trim()} className="portal-primary">{pending ? 'Posting…' : 'Post comment'}</button>
        </form>
      )}
      {error && <p className="mt-2 text-sm" role="alert">{error}</p>}
      {loadError ? <p className="mt-3 text-sm" role="alert">{loadError} Use Refresh to try again.</p>
        : !page ? <p className="mt-3 text-sm" role="status">Loading comments…</p>
        : !page.comments.length ? <p className="mt-3 text-sm">No comments yet.</p>
        : <ul className="mt-4 divide-y divide-neutral-200 rounded-lg border border-neutral-300 bg-white">
          {page.comments.map((comment) => (
            <li key={comment.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="min-w-0 break-words">
                  <span className="font-semibold">{comment.author}</span>
                  {admin && <span className="ml-2 text-neutral-700">· {comment.title}</span>}
                  <time dateTime={comment.createdAt} className="ml-2 text-xs text-neutral-600">
                    {new Date(comment.createdAt).toLocaleDateString()}
                  </time>
                </div>
                {admin && (comment.hiddenAt ? <span>Hidden</span>
                  : <button className={button} type="button" disabled={pending} onClick={() => hide(comment.id)}>Hide comment</button>)}
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{comment.body}</p>
            </li>
          ))}
        </ul>}
      {(offset > 0 || next !== null) && (
        <nav aria-label="Discussion pages" className="mt-3 flex gap-2">
          <button className={button} type="button" disabled={offset === 0} onClick={() => load(offset - 25)}>Previous</button>
          <button className={button} type="button" disabled={next === null} onClick={() => load(next)}>Next</button>
        </nav>
      )}
    </section>
  );
}
