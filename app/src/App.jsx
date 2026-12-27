import { useEffect, useState } from 'react';
import { requestAuth } from './api.js';

const primary = 'rounded bg-black px-4 py-2.5 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-50';
const inputClass = 'mt-1 w-full rounded border border-neutral-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2';

/** @returns {import('react').ReactElement} The account view. */
export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [registration, setRegistration] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    requestAuth('get-session', undefined, controller.signal)
      .then(setUser)
      .catch(() => { if (!controller.signal.aborted) setSessionError(true); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setPending(true);
    try {
      const action = user ? 'sign-out' : registration ? 'sign-up/email' : 'sign-in/email';
      setUser(await requestAuth(action, body));
      setRegistration(false);
    } catch (failure) {
      setError(failure.message === 'Failed to fetch' ? 'Connection failed. Try again.' : failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <p className="mb-8 font-mono text-sm">VibeBreak</p>
      {checking ? <p role="status">Checking your session…</p> : sessionError ? (
        <>
          <h1 className="text-3xl font-semibold">Account unavailable</h1>
          <p className="my-4" role="alert">We couldn’t check your session. Reload to try again.</p>
          <button className={primary} type="button" onClick={() => location.reload()}>Reload</button>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-semibold">{user ? `Welcome, ${user.name}` : registration ? 'Create an account' : 'Sign in'}</h1>
          {user && <p className="mt-2 break-all text-neutral-700">{user.email}</p>}
          <form className="mt-6 grid gap-4" onSubmit={submit} key={user ? 'account' : registration ? 'register' : 'login'}>
            {!user && (
              <>
                {registration && <label>Name<input className={inputClass} name="name" autoComplete="name" required maxLength={80} /></label>}
                <label>Email<input className={inputClass} type="email" name="email" autoComplete="email" required maxLength={254} /></label>
                <label>
                  Password
                  <input className={inputClass} type="password" name="password" autoComplete={registration ? 'new-password' : 'current-password'} required minLength={10} maxLength={64} />
                  {registration && <span className="mt-1 block text-sm text-neutral-700">Use 10 to 64 characters.</span>}
                </label>
              </>
            )}
            {error && <p role="alert" className="text-sm">{error}</p>}
            <button className={primary} disabled={pending} type="submit">
              {pending ? 'Please wait…' : user ? 'Sign out' : registration ? 'Create account' : 'Sign in'}
            </button>
          </form>
          {!user && (
            <button className="mt-4 underline" disabled={pending} type="button" onClick={() => { setError(''); setRegistration(!registration); }}>
              {registration ? 'Already have an account? Sign in' : 'Create an account'}
            </button>
          )}
        </>
      )}
    </main>
  );
}
