import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const button = 'rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 disabled:opacity-50';

/** @returns {import('react').ReactElement} Public leaderboard. */
export default function Leaderboard() {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const next = page?.nextOffset ?? null;

  useEffect(() => {
    const controller = new AbortController();
    requestJson(`/api/leaderboard?offset=${offset}`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setPage(value); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [offset, revision]);

  function load(value) {
    setOffset(value);
    setPage(null);
    setError('');
    setRevision((count) => count + 1);
  }

  return (
    <section className="portal-page" aria-labelledby="leaderboard-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="leaderboard-title" className="portal-title">Leaderboard</h1>
        <button className={button} type="button" onClick={() => load(offset)}>Refresh</button>
      </div>
      {error ? <p className="portal-panel mt-6" role="alert">{error} Use Refresh to retry.</p>
        : !page ? <p className="portal-panel mt-6" role="status">Loading leaderboard…</p>
        : !page.entries.length ? <p className="portal-panel mt-6">No scored solutions yet.</p> : (
          <div className="portal-panel mt-6">
            <table className="w-full table-fixed text-left">
              <thead><tr className="border-b border-neutral-300 text-sm text-neutral-700">
                <th scope="col" className="w-12 py-2 sm:w-20">Rank</th><th scope="col">Name</th>
                <th scope="col" className="w-16 text-right sm:w-24">Points</th><th scope="col" className="w-16 text-right sm:w-24">Solved</th>
              </tr></thead>
              <tbody className="divide-y divide-neutral-200">{page.entries.map((entry, index) => (
                <tr key={offset + index}>
                  <td className="py-3 tabular-nums">{entry.rank}</td><td className="break-words px-1 font-medium">{entry.name}</td>
                  <td className="text-right tabular-nums">{entry.points}</td><td className="text-right tabular-nums">{entry.solved}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      {(offset > 0 || next !== null) && (
        <nav className="mt-4 flex gap-3" aria-label="Leaderboard pages">
          <button className={button} type="button" disabled={!offset} onClick={() => load(Math.max(0, offset - 25))}>Previous</button>
          <button className={button} type="button" disabled={next === null} onClick={() => load(next)}>Next</button>
        </nav>
      )}
    </section>
  );
}
