import { useEffect, useState } from 'react';
import { requestJson } from './api.js';

const button = 'rounded border border-neutral-400 px-3 py-2 text-sm focus-visible:outline-2 disabled:opacity-50';
const roles = { user: 'Learner', superadmin: 'Superadmin', superadmin_pending: 'Superadmin enrollment' };

/** @returns {import('react').ReactElement} The paginated superadmin account directory. */
export default function AdminAccounts() {
  const [offset, setOffset] = useState(0);
  const [request, setRequest] = useState(0);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const next = page?.nextOffset ?? null;
  function load(next) {
    setPage(null);
    setError('');
    setOffset(next);
    setRequest((value) => value + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    requestJson(`/api/admin/accounts?offset=${offset}`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setPage(value); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [offset, request]);

  return (
    <section className="portal-page" aria-labelledby="admin-accounts">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="admin-accounts" className="portal-title">Accounts</h1>
        <button className={button} type="button" onClick={() => load(offset)}>Refresh</button>
      </div>
      {error ? <p className="portal-panel mt-5" role="alert">{error} Use Refresh to retry.</p>
        : !page ? <p className="portal-panel mt-5" role="status">Loading accounts…</p>
        : !page.accounts.length ? <p className="portal-panel mt-5">No accounts on this page.</p>
        : (
          <ul className="mt-5 divide-y divide-neutral-200 rounded-xl border border-neutral-300 bg-white">
            {page.accounts.map((account) => (
              <li key={account.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold">{account.name}</h2>
                  <p className="break-all text-sm text-neutral-700">{account.email}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-sm">
                  <span className="rounded bg-neutral-100 px-2 py-1">{roles[account.role] ?? account.role}</span>
                  <time className="px-2 py-1 text-neutral-600" dateTime={account.createdAt}>
                    Joined {new Date(account.createdAt).toLocaleDateString()}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      {(offset > 0 || next !== null) && (
        <nav className="mt-4 flex gap-2" aria-label="Account pages">
          <button className={button} type="button" disabled={!offset} onClick={() => load(offset - 25)}>Previous</button>
          <button className={button} type="button" disabled={next === null} onClick={() => load(next)}>Next</button>
        </nav>
      )}
    </section>
  );
}
