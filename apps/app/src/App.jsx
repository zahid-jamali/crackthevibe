import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { requestAuth } from './api.js';
import Projects from './Projects.jsx';
import Leaderboard from './Leaderboard.jsx';
import AccountPanel from './AccountPanel.jsx';

const Workspace = lazy(() => import('./Workspace.jsx'));

/** @returns {import('react').ReactElement} The account view. */
export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [registration, setRegistration] = useState(false);
  const [challenge, setChallenge] = useState(false);
  const [setupKey, setSetupKey] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [workspace, setWorkspace] = useState(null);
  const refreshCatalog = useCallback(() => setCatalogRevision((current) => current + 1), []);
  const enrollment = user?.needsTotpSetup;

  useEffect(() => {
    const controller = new AbortController();
    requestAuth('get-session', undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setUser(result?.user ?? null); })
      .catch(() => { if (!controller.signal.aborted) setSessionError(true); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, []);

  async function perform(action, body) {
    if (pending) return;
    setError('');
    setNotice('');
    setPending(true);
    try {
      const result = await requestAuth(action, body);
      if (action === 'sign-out') setWorkspace(null);
      if (action === 'two-factor/enable') {
        const key = new URL(result.totpURI).searchParams.get('secret');
        if (!key) throw new Error('Could not load the setup key. Try again.');
        setSetupKey(key);
        return;
      }
      setUser(result.user ?? null);
      setChallenge(Boolean(result.twoFactorRequired));
      setSetupKey('');
      setRegistration(false);
      if (result.signInRequired) setNotice('Authenticator enabled. Sign in with your password and a current code.');
    } catch (failure) {
      setError(failure instanceof TypeError ? 'Connection failed. Try again.' : failure.message);
    } finally {
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    let action;
    if (challenge) action = 'two-factor/verify-totp';
    else if (enrollment) action = setupKey ? 'two-factor/confirm-enrollment' : 'two-factor/enable';
    else if (user) action = 'sign-out';
    else action = registration ? 'sign-up/email' : 'sign-in/email';
    perform(action, Object.fromEntries(new FormData(event.currentTarget)));
  }

  if (workspace && user && !enrollment) {
    return (
      <main className="pt-8">
        <Suspense fallback={<p className="px-6" role="status">Loading challenge workspace…</p>}>
          <Workspace key={workspace} slug={workspace} onClose={() => setWorkspace(null)} onSolved={refreshCatalog} />
        </Suspense>
      </main>
    );
  }

  return (
    <main>
      <AccountPanel key={user ? 'signed-in' : 'signed-out'} user={user} checking={checking} sessionError={sessionError}
        registration={registration} challenge={challenge} setupKey={setupKey} pending={pending} error={error} notice={notice}
        onSubmit={submit} onChangeMode={() => { setError(''); setNotice(''); setRegistration((current) => !current); }}
        onBack={() => { setChallenge(false); setError(''); }} onSignOut={() => perform('sign-out', {})} />
      {user?.role === 'superadmin' && <Projects admin onPublished={refreshCatalog} />}
      <Projects key={`${catalogRevision}:${Boolean(user)}`} onOpen={user && !enrollment ? setWorkspace : undefined} />
      <Leaderboard key={catalogRevision} />
    </main>
  );
}
