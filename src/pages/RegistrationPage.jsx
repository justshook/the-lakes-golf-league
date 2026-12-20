import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { useLeague } from '../LeagueContext';
import { summarizePlayerResults, summarizePlayerAwards } from '../lib/player-summary';
import { REGISTRATION, DUES_PRODUCT } from '../lib/dues-product';
import { formatMoney } from '../lib/ledger';
import { checkoutResult, stripeUrl } from '../lib/payment-display';
import { registration } from '../services/registration';
import LeagueReceipt from '../components/LeagueReceipt';
import RegisterPage from './RegisterPage';
import RegistrationLogin from '../components/RegistrationLogin';

const labels = { 'full-time': 'Full-time member', substitute: 'Substitute' };
const primary = 'w-full h-auto min-h-14 whitespace-normal bg-cta-500 text-forest-950 hover:bg-cta-400 text-base font-bold';
const panel = 'rounded-2xl p-5 sm:p-7 space-y-4 shadow-sm';
const deposit = formatMoney(REGISTRATION.amount_cents);
const dues = formatMoney(DUES_PRODUCT.amount_cents);
const sample = { player_id: 9001, email: 'alex@example.test' };
const pendingPlayer = 'lakes:join:expected-player';
function rememberPlayer(id) {
  try {
    if (id) sessionStorage.setItem(pendingPlayer, String(id));
    else sessionStorage.removeItem(pendingPlayer);
  } catch { /* Authentication and roster checks are independent of browser storage. */ }
}
function expectedPlayer() {
  try { return sessionStorage.getItem(pendingPlayer); } catch { return null; }
}

export default function RegistrationPage() {
  const session = usePlayerSession();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('invite'));
  const [hint, setHint] = useState(session.isDemo ? sample : null);
  const [checking, setChecking] = useState(!!token && !session.isDemo);
  const [invalid, setInvalid] = useState(false);
  const [previewEmail, setPreviewEmail] = useState(session.isDemo && params.has('email'));
  useEffect(() => {
    if (!token || session.isDemo) return;
    let active = true;
    // Scrub the opaque hint before linking out. Never put it in a provider redirect.
    navigate('/join', { replace: true });
    rememberPlayer(null);
    registration('invite', { token }).then(value => {
      if (active) { setHint(value); rememberPlayer(value.player_id); }
    }).catch(() => { if (active) setInvalid(true); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token, session.isDemo]);
  const expected = hint?.player_id ?? expectedPlayer();
  const mismatch = expected && String(expected) !== String(session.playerId);
  async function switchAccount() {
    if (!hint) rememberPlayer(null);
    await session.signOut();
  }

  let body;
  if (checking || session.loading) body = <p role="status">Checking your league account…</p>;
  else if (previewEmail) body = <Card className={panel}>
    <h1 className="page-heading text-balance">Join us for the Monday Night League in 2027</h1>
    <p>Hi Alex,</p>
    <p>Monday golf is back at Arlington Lakes! Choose a full-time spot or sign up as a substitute. The 48 full-time spots are first come, first served.</p>
    <Button className={primary} onClick={() => setPreviewEmail(false)}>Sign in and reserve my spot <ArrowRight /></Button>
  </Card>;
  else if (!session.user) body = <Card className={panel}>
    {invalid && <p role="alert">We couldn’t open your personal link. Enter the email you used last year or reply to your invitation for help.</p>}
    <RegistrationLogin hint={hint} />
  </Card>;
  else if (!session.playerId && !mismatch && !session.profileError) body = <RegisterPage key={session.user.id} />;
  else if (!session.playerId || mismatch) body = <Card className={panel}>
    <h1 className="page-heading">Check your account</h1>
    <p className="break-words">You’re signed in as <strong>{session.user.email}</strong>. {session.profileError ? 'We couldn’t load your profile. Try again.' : 'Please use the league email that received your invitation.'}</p>
    {session.profileError && <Button onClick={session.refreshProfile}>Try again</Button>}
    <Button className="w-full" onClick={switchAccount}>Use another account</Button>
    <p>If your email has changed, reply to your invitation for help.</p>
  </Card>;
  else body = <Reservation key={session.user.id} returned={params.get('checkout')} demoFull={session.isDemo && params.has('full')} />;

  return <div className="mx-auto max-w-lg space-y-4 leading-relaxed">
    {body}
    {!previewEmail && <div className="text-center text-sm text-charcoal-600">
      <Link className="inline-flex min-h-11 items-center underline" to="/privacy">Privacy policy</Link>
    </div>}
  </div>;
}

function SeasonHistory() {
  const { playerId } = usePlayerSession();
  const { players, weeks, playerScores, weeklyGames, getPayoutLabel, isLoading, dataError } = useLeague();
  const player = players.find(p => String(p.id) === String(playerId));
  const results = summarizePlayerResults({ playerId, scores: playerScores, weeks, games: weeklyGames, period: '2026' });
  const awards = summarizePlayerAwards(player, weeks, getPayoutLabel, { period: '2026' });
  return <section className="rounded-2xl bg-forest-950 px-5 py-4 text-cream-100">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-display text-xl font-semibold">Your 2026 season</h2>
      <Link to="/profile" className="inline-flex min-h-11 items-center gap-1 text-sm underline">History <ArrowRight className="size-4"/></Link>
    </div>
    {isLoading ? <p>Loading results…</p> : dataError || !player ? <p>We couldn’t load your scores. You can still register.</p> :
      !results.roundCount && !awards.awards.length ? <p>No results recorded for 2026.</p> :
      <dl className="mt-2 flex flex-wrap justify-between gap-3 border-t border-white/20 pt-3">
        {Object.entries({ Rounds: results.roundCount, ...(results.bestGross == null ? { 'Team rounds': results.teamCount } : { 'Best gross': results.bestGross }), 'Awards': awards.invalidCount ? '—' : formatMoney(awards.totalCents) }).map(([key, value]) =>
          <div key={key}><dt className="text-sm text-cream-200">{key}</dt><dd className="font-display text-2xl font-semibold">{value}</dd></div>)}
      </dl>}
  </section>;
}

function MembershipSummary({ membership, busy, onCheckout }) {
  const fullTime = membership === 'full-time';
  return <>
    <h1 className="page-heading text-balance">Confirm your membership</h1>
    <div className="overflow-hidden rounded-xl border">
      <div className="bg-forest-950 px-4 py-3 text-cream-100">
        <p className="text-sm text-cream-200">Membership</p>
        <h2 className="font-display text-2xl font-semibold">{labels[membership]}</h2>
      </div>
      <dl className="divide-y px-4">
        <div className="flex items-center justify-between gap-2 py-3">
          <dt className="font-semibold">Secure your spot<span className="block text-sm text-forest-800">Due now</span></dt>
          <dd className="text-2xl font-bold tabular-nums text-forest-950">{deposit}</dd>
        </div>
        {fullTime && <div className="flex items-center justify-between gap-2 py-3">
          <dt className="font-semibold">League dues<span className="block text-sm font-normal text-charcoal-600">Due by April 1</span></dt>
          <dd className="text-2xl font-semibold tabular-nums">{dues}</dd>
        </div>}
      </dl>
    </div>
    <p><strong>Lock in your spot.</strong> The {deposit} deposit secures your league spot and is non-refundable.</p>
    {fullTime && <p>League dues will be {dues} and will cover all games and two dinners during the golf season.</p>}
    <Button className={primary} onClick={onCheckout} disabled={busy}>{busy ? 'Opening Stripe…' : 'Checkout'}</Button>
  </>;
}

function Reservation({ returned, demoFull }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, isDemo, loadRegistrationProfile } = usePlayerSession();
  const [data, setData] = useState(isDemo ? { eligible: true, enabled: true, status: 'unpaid', available: demoFull ? 0 : 17, prior_type: 'full-time' } : null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const selection = location.state?.registration;
  const confirming = selection?.playerId === profile.player_id && Object.hasOwn(labels, selection?.membership);
  const heading = React.useRef(null);
  useEffect(() => {
    rememberPlayer(null);
    if (isDemo) return;
    let active = true, timer, attempts = 0;
    async function refresh() {
      try {
        const result = await registration('status');
        if (!active) return;
        setData(result);
        if (result.eligible && ++attempts < 12 && (result.status === 'pending' ||
          (returned === 'returned' && ['creating','open','unpaid'].includes(result.status)))) {
          timer = setTimeout(refresh, 2500);
        }
      } catch (cause) { if (active) setError(cause.message); }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [revision, isDemo, returned]);
  const resume = ['creating','open'].includes(data?.status);
  const suggested = data?.prior_type === 'full-time' && !data.available ? '' : data?.prior_type;
  const membership = resume ? data.membership : confirming ? selection.membership : choice || suggested;
  const paid = data?.status === 'paid';
  useEffect(() => {
    if (paid && data?.mode !== 'test' && !profile.season) {
      loadRegistrationProfile().catch(cause => setError(cause.message));
    }
  }, [paid, data?.mode, profile.season, loadRegistrationProfile, revision]);
  const waiting = data?.status === 'pending' || (returned === 'returned' && (resume || data?.status === 'unpaid'));
  const review = ['disputed', 'refunded', 'partially_refunded'].includes(data?.status);
  const test = data?.mode === 'test' && (data?.enabled || paid);
  const receipt = stripeUrl(data?.receipt);
  const showSummary = data?.enabled && data.eligible && !waiting && !review && !paid && (resume || confirming);
  useEffect(() => {
    const title = heading.current?.querySelector('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
      document.title = title.textContent + ' · Arlington Lakes Golf League';
      window.scrollTo(0, 0);
    }
  }, [showSummary, paid]);

  function signUp() {
    // Browser Back can change the selection until the player opens Stripe.
    navigate('/join', { state: { registration: { playerId: profile.player_id, membership } } });
  }

  async function reserve() {
    if (busy || !membership) return;
    if (isDemo) { setData({ ...data, membership, status: 'paid' }); return; }
    setBusy(true);
    setError('');
    try {
      const outcome = checkoutResult(await registration('reserve', { membership }));
      if (outcome.url) { window.location.assign(outcome.url); return; }
    } catch (cause) {
      setError(cause.message);
      if (cause.code === 'full') {
        setData(current => ({ ...current, available: 0 }));
        setChoice('');
        navigate('/join', { replace: true });
      }
    }
    setRevision(v => v+1);
    setBusy(false);
  }

  return <div ref={heading} className="space-y-4">
    {!showSummary && <h1 className="page-heading">{paid ? (test ? 'Test payment confirmed' : 'Your spot is reserved!') : `Welcome, ${profile.name?.split(' ')[0] || 'golfer'}!`}</h1>}
    {test && <p className="rounded-xl bg-amber-100 p-3 font-semibold">Stripe test mode · No real charge or spot reserved</p>}
    <Card className={panel} aria-live="polite">
      {error && <div role="alert" className="text-destructive"><p>{error}</p><button className="underline" onClick={() => { setError(''); setRevision(v => v+1); }}>Check again</button></div>}
      {!data ? !error && <p>Checking registration…</p> : !data.eligible ? <p>Contact the commissioner to confirm your eligibility before registering.</p>
        : paid ? <>
          <CheckCircle2 className="size-12 text-forest-800" />
          <h2 className="font-display text-2xl font-semibold">{labels[data.membership]} · 2027</h2>
          <p>{profile.name}, your $20 non-refundable membership deposit is confirmed. {data.membership === 'full-time' && 'We’ll email you separately about league dues.'}</p>
          <LeagueReceipt details={data.leagueReceipt} player={profile.name} membership={labels[data.membership]} test={test} stripeReceipt={receipt} />
          {test || profile.season?.complete
            ? <Button asChild className="w-full text-base"><Link to="/">Go to My Week <ArrowRight /></Link></Button>
            : <><p>Finish your 2027 profile to get ready for the season. Confirm your contact details, add a photo, choose tee times and check your handicap.</p>
              {profile.season ? <Button asChild className="w-full text-base"><Link to="/profile">Finish my profile <ArrowRight /></Link></Button>
                : !error && <p role="status">Loading your profile…</p>}</>}
        </> : waiting ? <>
          <h2 className="font-display text-2xl font-semibold">Checking your payment</h2>
          <p>Please don’t pay again. Your spot is confirmed once Stripe verifies the payment.</p>
          <Button variant="outline" onClick={() => setRevision(v => v+1)}>Check payment status</Button>
        </> : review ? <p>Your deposit is marked {data.status.replaceAll('_',' ')}. Please contact the commissioner to confirm your membership before paying again.</p>
        : !data.enabled ? <p>Registration is closed. We’ll email you when it opens.</p>
        : showSummary ? <>
          {resume && returned === 'cancelled' && <p role="status">Checkout closed. Your selection is held until {new Date(data.expires_at).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' })}.</p>}
          <MembershipSummary membership={membership} onCheckout={reserve} busy={busy} />
        </> : <>
          {['expired','failed'].includes(data.status) && <p>Your last checkout {data.status}. Please choose a spot and try again.</p>}
          <fieldset className="space-y-2">
            <legend className="font-display text-2xl font-bold text-forest-950">Choose your membership</legend>
            {Object.entries(labels).map(([value, label]) => {
              const full = value === 'full-time';
              const disabled = full && !data.available;
              return <label key={value} className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 ${disabled ? 'text-charcoal-600' : 'cursor-pointer'} ${membership === value ? 'border-forest-800 bg-forest-900/5' : 'border-border'}`}>
                <input type="radio" name="membership" value={value} disabled={disabled || busy} checked={membership === value} onChange={() => setChoice(value)} className="size-5 min-h-0 shrink-0 accent-forest-900" />
                <span><strong className="block">{label}</strong><span className="block text-sm">{full ? (disabled ? 'All 48 spots are taken or on hold' : `${data.available} of 48 spots available`) : 'Fill in as needed'}</span></span>
              </label>;
            })}
          </fieldset>
          <Button className={primary} onClick={signUp} disabled={busy || !membership || (membership === 'full-time' && !data.available)}>
            Sign up
          </Button>
        </>}
    </Card>
    {paid && <SeasonHistory />}
    {isDemo && paid && <a className="block text-center underline" href="/join?email">Restart preview</a>}
  </div>;
}
