import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck, KeyRound } from 'lucide-react';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { rememberAuthDestination } from '../lib/auth-callback';
import { Button } from './ui/button';
import { Input } from './ui/input';

export default function RegistrationLogin({ hint }) {
  const session = usePlayerSession();
  const navigate = useNavigate();
  const [email, setEmail] = useState(hint?.email || '');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const disabled = pending || !session.configured;

  async function submit(event) {
    event.preventDefault();
    if (disabled) return;
    setError('');
    setPending(true);
    const action = event.nativeEvent.submitter?.value;
    try {
      if (action === 'google') {
        rememberAuthDestination('google', '/join');
        await session.signInWithGoogle({ registration: true, email: hint?.email });
      } else {
        rememberAuthDestination('password', '/join');
        await session.requestPasswordSetup(email, true);
        setSent(true);
      }
    } catch {
      setError('We couldn’t start sign-in. Check your league email and try again in a minute.');
    } finally { setPending(false); }
  }

  if (sent) return <div className="space-y-4" role="status">
    <MailCheck className="size-10 text-forest-900" />
    <h1 className="page-heading">Check your inbox</h1>
    <p>Use the link sent to <strong className="break-all">{email}</strong> to create your password.</p>
    {session.isDemo && <Button className="w-full" onClick={async () => {
      await session.signInWithPassword(email, 'demo');
      navigate('/account/password?next=%2Fjoin');
    }}>Preview the email link</Button>}
    <Button variant="outline" onClick={() => setSent(false)}>Back to sign in</Button>
  </div>;

  return <form onSubmit={submit} className="space-y-4">
    <h1 className="page-heading text-balance">Sign in for 2027</h1>
    {!hint && <p>Returning players, use your roster email. New players can sign in to apply for commissioner approval.</p>}
    <div>
      <label htmlFor="league-email" className="mb-1.5 block font-semibold">Your league email</label>
      <Input id="league-email" type="email" autoComplete="username" required readOnly={!!hint} placeholder="you@example.com"
        className="h-12 text-base read-only:bg-cream-100" value={email} onChange={e => setEmail(e.target.value)} />
    </div>
    <Button type="submit" value="setup" className="h-14 w-full text-base font-semibold" disabled={disabled}>
      <KeyRound />Create a password
    </Button>
    {session.googleEnabled && <>
      <div className="flex items-center gap-3 text-charcoal-600"><hr className="flex-1"/>or<hr className="flex-1"/></div>
      <Button type="submit" value="google" formNoValidate variant="outline" className="h-14 w-full bg-white text-base font-semibold" disabled={disabled}>
          <svg className="!size-5" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.94a5.08 5.08 0 0 1-2.2 3.34v2.76h3.57c2.1-1.93 3.29-4.76 3.29-8.11Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.31-2.64l-3.57-2.76c-.99.66-2.25 1.05-3.74 1.05-2.87 0-5.3-1.94-6.17-4.55H2.14v2.85A11.04 11.04 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.83 14.1a6.63 6.63 0 0 1 0-4.2V7.05H2.14a11 11 0 0 0 0 9.9Z"/><path fill="#EA4335" d="M12 5.35c1.62 0 3.06.56 4.2 1.64l3.15-3.14A10.55 10.55 0 0 0 12 1a11.04 11.04 0 0 0-9.86 6.05L5.83 9.9A6.53 6.53 0 0 1 12 5.35Z"/></svg>
          Continue with Google
        </Button>
      <p className="text-center text-charcoal-600">Sign in with your Google account.</p>
    </>}
    <Link to="/login?next=%2Fjoin" className="flex min-h-11 items-center justify-center text-center font-semibold underline">Sign in with an existing password</Link>
    {!session.configured && <p role="alert">Sign-in isn’t ready yet. Please contact the commissioner.</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {pending && <p role="status">One moment…</p>}
  </form>;
}
