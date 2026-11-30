'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { post } from './api-client';
import { Brand } from './app-shell';
import { GameIcon, PackArtwork } from './game-art';
import { siteName } from '../lib/brand';

export function SignIn({
  discordEnabled,
  bootstrapNeeded,
  initialError,
}: {
  discordEnabled: boolean;
  bootstrapNeeded: boolean;
  initialError: string;
}) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  async function discordSignIn() {
    setBusy(true);
    setError('');
    try {
      const result = await post('auth/discord/start', {});
      window.location.assign(result.url);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await post('login', { email: form.get('email'), password: form.get('password') });
      window.location.assign('/');
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <header className="site-header auth-header">
        <div className="topbar">
          <Brand />
          <span className="badge">Invite-only realms</span>
        </div>
      </header>
      <main id="main" className="login-shell">
        <section className="intro">
          <h1>
            Open packs. Collect your <em>favorite characters</em>.
          </h1>
          <p className="intro-copy">
            Build a collection with your community, trade the cards you love and chase the rare ones
            — on the web or right inside Discord.
          </p>
          <div className="login-card-fan" aria-hidden="true">
            <PackArtwork index={0} name="All Characters" />
            <PackArtwork index={1} name="Shōnen" motif="shonen" />
            <PackArtwork index={2} name="Seinen" motif="seinen" />
          </div>
          <ul className="intro-points">
            <li>
              <GameIcon name="packs" /> Packs with real odds
            </li>
            <li>
              <GameIcon name="trades" /> Trading &amp; market
            </li>
            <li>
              <GameIcon name="shield" /> Your server, your data
            </li>
          </ul>
        </section>
        <section className="panel login-panel">
          <h2>Sign in to {siteName}</h2>
          <p className="quiet">Sign in to your private collection.</p>
          {bootstrapNeeded && (
            <div className="setup-note" role="status">
              <strong>First-time setup is needed</strong>
              <p>
                No administrator account exists yet. Run{' '}
                <code>docker compose exec web pnpm bootstrap</code> and choose your website email
                and password.
                {discordEnabled && ' Or continue below with your configured Discord admin account.'}
              </p>
            </div>
          )}
          {discordEnabled && (
            <>
              <button
                className="wide discord-button"
                onClick={discordSignIn}
                disabled={busy || !ready}
              >
                Continue with Discord
              </button>
              <p className="login-divider">
                <span>or use your local account</span>
              </p>
            </>
          )}
          <form method="post" onSubmit={submit}>
            <fieldset className="create-fields" disabled={!ready}>
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                maxLength={254}
                required
              />
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={256}
                aria-describedby="password-help"
                required
              />
              <p id="password-help" className="field-help">
                Your website password (12–256 characters) — not the database password from .env.
              </p>
              <button className="wide" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in →'}
              </button>
              <p className="error" role="alert">
                {error}
              </p>
            </fieldset>
          </form>
          <p className="form-note">
            {discordEnabled
              ? 'Signing in with Discord shows your Discord name to members of your realms. '
              : ''}
            No account yet? Ask your realm administrator for an invitation.
          </p>
        </section>
      </main>
      <footer className="site-footer">
        <span>
          <strong>{siteName}</strong> · an open-source card engine
        </span>
        <span>Free to play · Self-hosted · Export your progress anytime</span>
      </footer>
    </>
  );
}
