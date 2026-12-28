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
    <section className="mx-auto mb-16 max-w-4xl px-6" aria-labelledby="leaderboard-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="leaderboard-title" className="text-2xl font-semibold">Leaderboard</h2>
        <button className={button} type="button" onClick={() => load(offset)}>Refresh</button>
      </div>
      {error ? <p className="mt-4" role="alert">{error}</p> : !page ? <p className="mt-4" role="status">Loading leaderboard…</p>
        : !page.entries.length ? <p className="mt-4">No scored solutions yet.</p> : (
          <table className="mt-4 w-full table-fixed text-left">
            <thead><tr className="border-b border-neutral-400">
              <th scope="col" className="w-12 py-2">Rank</th><th scope="col">Name</th>
              <th scope="col" className="w-16 text-right">Points</th><th scope="col" className="w-16 text-right">Solved</th>
            </tr></thead>
            <tbody>{page.entries.map((entry, index) => (
              <tr key={offset + index} className="border-b border-neutral-200">
                <td className="py-2">{entry.rank}</td><td className="break-words px-1">{entry.name}</td>
                <td className="text-right">{entry.points}</td><td className="text-right">{entry.solved}</td>
              </tr>
            ))}</tbody>
          </table>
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
