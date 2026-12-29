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
  const [section, setSection] = useState(null);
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
      if (action === 'sign-out') {
        setWorkspace(null);
        setSection('Challenges');
      } else if (result.user?.role === 'superadmin') {
        setWorkspace(null);
        setSection('Challenge review');
      }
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
      if (result.signInRequired) {
        setSection('Sign in');
        setNotice('Authenticator enabled. Sign in with your password and a current code.');
      }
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
    else action = registration ? 'sign-up/email' : 'sign-in/email';
    perform(action, Object.fromEntries(new FormData(event.currentTarget)));
  }

  if (workspace && user && !enrollment) {
    return (
      <main>
        <Suspense fallback={<p className="px-6" role="status">Loading challenge workspace…</p>}>
          <Workspace key={workspace} slug={workspace} onClose={() => setWorkspace(null)} onSolved={refreshCatalog} />
        </Suspense>
      </main>
    );
  }

  const canBrowse = !checking && !sessionError && !enrollment && !challenge;
  const sections = user?.role === 'superadmin'
    ? ['Challenge review', 'Challenges', 'Leaderboard', 'Account']
    : ['Challenges', 'Leaderboard', user ? 'Account' : 'Sign in'];
  const current = canBrowse ? (sections.includes(section) ? section : sections[0]) : null;

  return (
    <>
      {canBrowse && (
        <header className="border-b border-neutral-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 px-5 sm:px-8">
            <p className="py-4 text-lg font-semibold tracking-tight">CrackTheVibe</p>
            <nav className="flex max-w-full flex-wrap gap-x-4 sm:gap-x-6" aria-label="Portal">
              {sections.map((name) => (
                <button key={name} type="button" aria-current={current === name ? 'page' : undefined}
                  className="border-b-2 border-transparent py-3 text-sm font-semibold text-neutral-600 hover:text-black focus-visible:outline-2 aria-[current=page]:border-black aria-[current=page]:text-black"
                  onClick={() => {
                    if (name !== 'Sign in') setWorkspace(null);
                    setSection(name);
                  }}>{name === 'Challenge review' ? 'Review' : name}</button>
              ))}
            </nav>
          </div>
        </header>
      )}
      <main>
        {(!canBrowse || current === 'Account' || current === 'Sign in') && (
          <AccountPanel key={user ? 'signed-in' : 'signed-out'} user={user} checking={checking} sessionError={sessionError}
            registration={registration} challenge={challenge} setupKey={setupKey} pending={pending} error={error} notice={notice}
            onSubmit={submit} onChangeMode={() => { setError(''); setNotice(''); setRegistration((current) => !current); }}
            onBack={() => { setChallenge(false); setError(''); }} onSignOut={() => perform('sign-out', {})} />
        )}
        {current === 'Challenge review' && <Projects key="review" admin onPublished={refreshCatalog} />}
        {current === 'Challenges' && <Projects key={`${catalogRevision}:${Boolean(user)}`}
          onOpen={user ? setWorkspace : undefined} onSignIn={(slug) => {
            setWorkspace(slug);
            setSection('Sign in');
          }} />}
        {current === 'Leaderboard' && <Leaderboard key={catalogRevision} />}
      </main>
    </>
  );
}
