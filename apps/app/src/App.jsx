import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { requestAuth } from './api.js';
import Projects from './Projects.jsx';
import Leaderboard from './Leaderboard.jsx';
import AccountPanel from './AccountPanel.jsx';
import AdminAccounts from './AdminAccounts.jsx';
import ProjectDiscussion from './ProjectDiscussion.jsx';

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
  const admin = user?.role === 'superadmin';
  const sections = admin
    ? ['Challenge review', 'Accounts', 'Discussion', 'Challenges', 'Leaderboard', 'Account']
    : ['Challenges', 'Leaderboard', user ? 'Account' : 'Sign in'];
  const current = canBrowse ? (sections.includes(section) ? section : sections[0]) : null;
  const adminLayout = canBrowse && admin;

  function navigate(name) {
    if (name !== 'Sign in') setWorkspace(null);
    setSection(name);
  }

  return (
    <div className={adminLayout ? 'min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]' : undefined}>
      {adminLayout && (
        <header className="border-b border-neutral-800 bg-neutral-950 px-4 py-4 text-white lg:border-r lg:border-b-0 lg:px-5 lg:py-7">
          <p className="text-lg font-semibold tracking-tight">CrackTheVibe</p>
          <p className="mt-1 text-sm text-neutral-300">Administration</p>
          <nav className="mt-4 flex flex-wrap gap-1 lg:mt-8 lg:flex-col" aria-label="Administration">
            {sections.map((name) => (
              <button className="rounded px-2.5 py-2 text-left text-sm font-medium text-neutral-300 hover:bg-neutral-800 hover:text-white focus-visible:outline-2 aria-[current=page]:bg-neutral-800 aria-[current=page]:text-white"
                key={name} type="button" onClick={() => navigate(name)} aria-current={current === name ? 'page' : undefined}>
                {name === 'Challenges' ? 'Learner catalog' : name === 'Account' ? 'My account' : name}
              </button>
            ))}
          </nav>
        </header>
      )}
      {canBrowse && !admin && (
        <header className="border-b border-neutral-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 px-5 sm:px-8">
            <p className="py-4 text-lg font-semibold tracking-tight">CrackTheVibe</p>
            <nav className="flex max-w-full flex-wrap gap-x-4 sm:gap-x-6" aria-label="Portal">
              {sections.map((name) => (
                <button key={name} type="button" aria-current={current === name ? 'page' : undefined}
                  className="border-b-2 border-transparent py-3 text-sm font-semibold text-neutral-600 hover:text-black focus-visible:outline-2 aria-[current=page]:border-black aria-[current=page]:text-black"
                  onClick={() => navigate(name)}>{name}</button>
              ))}
            </nav>
          </div>
        </header>
      )}
      <main className="min-w-0">
        {(!canBrowse || current === 'Account' || current === 'Sign in') && (
          <AccountPanel key={user ? 'signed-in' : 'signed-out'} user={user} checking={checking} sessionError={sessionError}
            registration={registration} challenge={challenge} setupKey={setupKey} pending={pending} error={error} notice={notice}
            onSubmit={submit} onChangeMode={() => { setError(''); setNotice(''); setRegistration((current) => !current); }}
            onBack={() => { setChallenge(false); setError(''); }} onSignOut={() => perform('sign-out', {})} />
        )}
        {current === 'Challenge review' && <Projects key="review" admin onPublished={refreshCatalog} />}
        {current === 'Accounts' && <AdminAccounts />}
        {current === 'Discussion' && <ProjectDiscussion admin />}
        {current === 'Challenges' && <Projects key={`${catalogRevision}:${Boolean(user)}`}
          onOpen={user ? setWorkspace : undefined} onSignIn={(slug) => {
            setWorkspace(slug);
            setSection('Sign in');
          }} />}
        {current === 'Leaderboard' && <Leaderboard key={catalogRevision} />}
      </main>
    </div>
  );
}
