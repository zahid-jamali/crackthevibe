import { useState } from 'react';

const field = 'block w-full rounded-lg border border-neutral-400 bg-white px-3.5 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2';
const primary = 'portal-primary';
const secondary = 'font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60';

function PasswordField({ registration = false }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="mb-1.5 block text-sm font-semibold" htmlFor="account-password">Password</label>
      <div className="relative">
        <input className={`${field} pr-20`} id="account-password" name="password" type={show ? 'text' : 'password'}
          autoComplete={registration ? 'new-password' : 'current-password'} required minLength={10} maxLength={64}
          aria-describedby={registration ? 'account-password-hint' : undefined} />
        <button className="absolute inset-y-1 right-1.5 rounded-md px-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2"
          type="button" aria-controls="account-password" aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </div>
      {registration && <p id="account-password-hint" className="mt-1.5 text-sm text-neutral-700">Use 10 to 64 characters.</p>}
    </div>
  );
}

/**
 * @param {{
 *   user: {name: string, email: string, role?: string, needsTotpSetup?: boolean}|null,
 *   checking: boolean, sessionError: boolean, registration: boolean, challenge: boolean,
 *   setupKey: string, pending: boolean, error: string, notice: string,
 *   onSubmit: (event: import('react').FormEvent) => void, onChangeMode: () => void,
 *   onBack: () => void, onSignOut: () => void
 * }} props
 */
export default function AccountPanel({
  user, checking, sessionError, registration, challenge, setupKey, pending, error, notice,
  onSubmit, onChangeMode, onBack, onSignOut,
}) {
  const [email, setEmail] = useState('');
  const enrollment = user?.needsTotpSetup;
  const codeStep = challenge || Boolean(setupKey);
  const showCredentials = !user && !challenge;
  const showContext = showCredentials && !checking && !sessionError;
  if (user && !enrollment) {
    return (
      <section className="portal-page" aria-labelledby="account-title">
        <h1 className="portal-title" id="account-title">Account</h1>
        <div className="portal-panel mt-6 max-w-2xl">
          <h2 className="text-lg font-semibold">Profile</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-medium text-neutral-600">Display name</dt>
              <dd className="mt-1 break-words font-medium">{user.name}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-neutral-600">Email address</dt>
              <dd className="mt-1 break-words font-medium">{user.email}</dd>
            </div>
            {user.role === 'superadmin' && (
              <div>
                <dt className="text-sm font-medium text-neutral-600">Role</dt>
                <dd className="mt-1 font-medium">Superadmin</dd>
              </div>
            )}
          </dl>
          <div className="mt-5 border-t border-neutral-200 pt-5">
            {error && <p className="mb-3" role="alert">{error}</p>}
            <button className={primary} type="button" disabled={pending} onClick={onSignOut}>
              {pending ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </section>
    );
  }

  let title = registration ? 'Create your account' : 'Sign in to CrackTheVibe';
  let description = registration ? 'Create an account to open project files and submit fixes.' : 'Pick up a challenge or review your previous results.';
  let action = registration ? 'Create account' : 'Sign in';
  let progress = registration ? 'Creating account…' : 'Signing in…';
  if (enrollment) {
    title = 'Set up an authenticator';
    description = 'Protect your superadmin account with an authenticator app.';
    action = 'Show setup key';
    progress = 'Preparing setup key…';
  }
  if (challenge) {
    title = 'Verify your sign-in';
    description = 'Enter the current six-digit code from your authenticator app.';
  }
  if (codeStep) {
    action = 'Verify code';
    progress = 'Verifying code…';
  }

  return (
    <section className="mx-auto max-w-5xl px-5 pb-14 pt-8 sm:px-8 sm:pt-12" aria-label="Account">
      <div className={`mx-auto overflow-hidden rounded-2xl border border-neutral-300 bg-white ${showContext ? 'max-w-md lg:grid lg:max-w-4xl lg:grid-cols-[0.85fr_1fr]' : 'max-w-xl'}`}>
        {showContext && (
          <aside className="hidden bg-neutral-950 p-9 text-white lg:flex lg:flex-col lg:justify-between">
            <p className="font-mono text-sm font-semibold">CrackTheVibe</p>
            <div className="mt-16">
              <p className="max-w-xs text-4xl font-semibold leading-tight tracking-tight">Your debugging workspace</p>
              <p className="mt-4 leading-7 text-neutral-300">Open a Node.js project, work through its files and check your fix against sandbox tests.</p>
            </div>
          </aside>
        )}
        <div className="min-w-0 p-5 sm:p-8 lg:p-10">
          <p className={`mb-6 font-mono text-sm font-semibold ${showContext ? 'lg:hidden' : ''}`}>CrackTheVibe</p>
          {checking ? <p role="status">Checking your session…</p> : sessionError ? (
            <>
              <h1 className="text-3xl font-semibold tracking-tight">Account unavailable</h1>
              <p className="my-4 text-neutral-700" role="alert">We couldn’t check your session. Reload to try again.</p>
              <button className={primary} type="button" onClick={() => location.reload()}>Reload</button>
            </>
          ) : (
            <>
              <h1 className="break-words text-3xl font-semibold tracking-tight">{title}</h1>
              <p className="mt-2 break-words text-neutral-700">{description}</p>
              {notice && <p className="mt-4 rounded-lg bg-neutral-100 p-3 text-sm" role="status">{notice}</p>}
              <form className="mt-6 grid gap-4" onSubmit={onSubmit} key={title + action} aria-busy={pending}>
                {showCredentials && (
                  <>
                    {registration && (
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold" htmlFor="account-name">Display name</label>
                        <input className={field} id="account-name" name="name" autoComplete="name" required maxLength={80} aria-describedby="account-name-hint" />
                        <p id="account-name-hint" className="mt-1.5 text-sm text-neutral-700">Shown on the public leaderboard.</p>
                      </div>
                    )}
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold" htmlFor="account-email">Email address</label>
                      <input className={field} id="account-email" type="email" name="email" autoComplete={registration ? 'email' : 'username'}
                        autoCapitalize="none" spellCheck={false} required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
                    </div>
                    <PasswordField registration={registration} />
                  </>
                )}
                {enrollment && !setupKey && <PasswordField />}
                {setupKey && (
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold" htmlFor="setup-key">Setup key</label>
                    <input className={`${field} font-mono`} id="setup-key" readOnly value={setupKey} aria-describedby="setup-key-hint" />
                    <p id="setup-key-hint" className="mt-1.5 text-sm text-neutral-700">Add the key to your app as a time-based account, then enter its current code.</p>
                  </div>
                )}
                {codeStep && (
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold" htmlFor="authenticator-code">Authenticator code</label>
                    <input className={`${field} max-w-48 font-mono tracking-widest`} id="authenticator-code" name="code"
                      inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
                  </div>
                )}
                {error && <p role="alert" className="rounded-lg border border-neutral-400 bg-neutral-100 px-3 py-2.5 text-sm">{error}</p>}
                <button className={primary} disabled={pending} type="submit">{pending ? progress : action}</button>
              </form>
              {showCredentials && (
                <p className="mt-5 text-sm text-neutral-700">
                  {registration ? 'Already have an account?' : 'New to CrackTheVibe?'}{' '}
                  <button className={secondary} disabled={pending} type="button" onClick={onChangeMode}>
                    {registration ? 'Sign in' : 'Create an account'}
                  </button>
                </p>
              )}
              {challenge && <button className={`mt-5 text-sm ${secondary}`} disabled={pending} type="button" onClick={onBack}>Back to sign in</button>}
              {enrollment && <button className={`mt-5 text-sm ${secondary}`} disabled={pending} type="button" onClick={onSignOut}>Sign out</button>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
