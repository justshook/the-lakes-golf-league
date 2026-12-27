import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useLeague } from '../contexts/league';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import WeekProvider from '../components/WeekProvider';
import { savePreview } from '../lib/tee-preview';
import AttendanceControl from '../components/AttendanceControl';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { scoreEntryStatus } from '../lib/live-scoring';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { getPlayerTeam } from '../lib/teams';
import { summarizePlayerResults, summarizePlayerAwards } from '../lib/player-summary';

const sameId = (a, b) => String(a) === String(b);
const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
function MyWeekContent() {
  const { players = [], weeks = [], weeklyGames = [], playerScores = [], rosterPending, rosterError, historyPending, historyError, requestHistory } = useLeague();
  const { user, playerId, isDemo, attendance = {}, rounds = {} } = usePlayerSession();
  const player = players.find(item => sameId(item.id, playerId));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const upcoming = [...weeks].sort((a, b) => a.date.localeCompare(b.date)).filter(item => item.date >= today && item.status !== 'finalized');
  const first = upcoming[0];
  const cancelled = first && (first.weatherCancelled || first.status === 'cancelled') ? first : null;
  const week = upcoming.find(item => !item.weatherCancelled && item.status !== 'cancelled');
  const game = weeklyGames.find(item => sameId(item.weekId, week?.id));
  const published = ['published', 'finalized'].includes(week?.status || rounds[String(week?.id)]?.status);
  const assignment = week && published ? getPlayerTeam({ playerId, weekId: week.id, teeSheet: week.teeSheet || [], game }) : null;
  const slot = published ? week?.teeSheet?.find(item => item.players?.some(id => sameId(id, playerId))) : null;
  const isOut = attendance[String(week?.id)]?.status === 'out';
  const historySection = React.useRef(null);
  React.useEffect(() => {
    if (!isDemo) savePreview(user?.id, week?.date, isOut ? null : slot?.time);
  }, [isDemo, user?.id, week?.date, isOut, slot?.time]);
  React.useEffect(() => {
    if (!requestHistory) return;
    if (!window.IntersectionObserver) { requestHistory(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        requestHistory(true);
        observer.disconnect();
      }
    });
    observer.observe(historySection.current);
    return () => observer.disconnect();
  }, [requestHistory]);
  const teammates = (assignment?.teammates || []).map(id => players.find(item => sameId(item.id, id))).filter(Boolean);
  const group = (slot?.players || []).map(id => players.find(item => sameId(item.id, id))).filter(Boolean);
  const results = summarizePlayerResults({ playerId, scores: playerScores, weeks, games: weeklyGames });
  const awards = summarizePlayerAwards(player, weeks);
  const date = week ? new Date(`${week.date}T12:00:00`) : null;
  const dateLabel = date?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const scoringWeek = [...weeks].sort((a, b) => b.date.localeCompare(a.date)).find(candidate =>
    scoreEntryStatus(candidate, { demo: isDemo, today }) === 'live'
    && attendance[String(candidate.id)]?.status !== 'out'
    && candidate.teeSheet?.some(group => group.players?.some(id => sameId(id, playerId)))
  );
  const { cards, scores: liveScores } = useLiveWeek(scoringWeek?.id, { poll: false });
  const scorecard = cards.find(card => card.member_ids.some(id => sameId(id, playerId)));
  const scores = [...playerScores, ...liveScores];
  const scoreRecorded = scores.some(score => sameId(score.player_id, playerId) && sameId(score.week_id, week?.id));
  const officialScore = scores.some(score => sameId(score.player_id, playerId) && sameId(score.week_id, scoringWeek?.id));
  const scoreDestination = officialScore && !scorecard ? `/results?week=${scoringWeek?.id}` : `/round/${scoringWeek?.id}`;
  const scoreAction = officialScore && !scorecard ? 'View recorded result' : scorecard?.submitted_at ? 'View submitted scorecard' : scorecard ? 'Resume round' : 'Start round';

  return <div className="mx-auto max-w-5xl space-y-6 sm:space-y-7">
    <h1 className="page-heading">My week</h1>
    {!week && <Button asChild className="h-12 w-full text-base sm:w-auto"><Link to="/join">2027 registration <ArrowRight /></Link></Button>}
    {cancelled && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>{new Date(`${cancelled.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} is cancelled.</strong> {week ? 'The next scheduled round is below.' : 'No later round is scheduled yet.'} <Link className="underline" to="/schedule">View schedule</Link></div>}
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden rounded-[20px] border-0 bg-forest-950 text-cream-100 shadow-none"><CardContent className="p-0">
          <div className="space-y-4 p-5 sm:p-7">
            {week && <p className="text-sm text-cream-200">{dateLabel}</p>}
            <h2 className="font-display text-3xl font-semibold leading-tight sm:text-5xl">
              {isOut ? 'You’re not playing' : slot?.time || (week ? published ? 'No tee time assigned' : 'Tee time pending' : 'No upcoming rounds')}
            </h2>
            {week && <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-cream-200">
              <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" aria-hidden="true" />Arlington Lakes</span>
              <span>{week.nineHoles === 'back' ? 'Back nine · Holes 10–18' : 'Front nine · Holes 1–9'}</span>
            </div>}
              {scoringWeek && <Button asChild className="w-full bg-cta-500 text-forest-950 hover:bg-cta-400 sm:w-auto"><Link to={scoreDestination}>{scoreAction}{!sameId(scoringWeek.id, week?.id) && ` · ${new Date(scoringWeek.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}<ArrowRight className="size-4" /></Link></Button>}
            {week && !isOut && !slot && <p className="text-sm leading-6 text-cream-200">
              {published ? 'Contact the commissioner if you expect to play.' : 'Your tee time will appear when the tee sheet is published.'}
            </p>}
          </div>
          {week && <div className="bg-cream-100 p-5 text-foreground sm:px-7"><AttendanceControl week={week} assigned={Boolean(slot)} /></div>}
        </CardContent></Card>

        {week && scoreRecorded && <div className="flex items-center gap-2 rounded-xl bg-forest-900/5 p-4 text-sm text-forest-900"><CheckCircle2 className="size-4" />Your score is recorded. <Link to="/results" className="ml-auto inline-flex min-h-11 items-center text-sm font-semibold underline">View result</Link></div>}
        {week && !isOut && slot && <section aria-labelledby="group-heading" className="space-y-3">
          <h2 id="group-heading" className="text-lg font-semibold">Your group</h2>
          {rosterPending && <p role="status">Loading your group…</p>}
          {rosterError && <p role="alert">Group names could not load. Open the tee sheet to try again.</p>}
          <ul className="divide-y divide-border">
            {group.map(member => <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <span className="min-w-0 break-words">{member.name}{sameId(member.id, playerId) && <span className="text-charcoal-600"> (you)</span>}</span>
              {teammates.some(person => sameId(person.id, member.id)) && <Badge variant="secondary">Teammate</Badge>}
            </li>)}
          </ul>
          {assignment?.isIncomplete && <p className="text-sm text-charcoal-600">Your commissioner is filling the remaining place on your team.</p>}
          <Button asChild variant="outline"><Link to={`/league?week=${encodeURIComponent(week.id)}#my-group`}>View tee sheet <ArrowRight aria-hidden="true" /></Link></Button>
        </section>}
      </div>
      <div className="space-y-5">
        {week && <section className="space-y-3" aria-labelledby="game-heading">
          <h2 id="game-heading" className="text-lg font-semibold">{game?.gameName || 'Game to be announced'}</h2>
          {week?.seasonWeek >= 17 && <Link className="inline-block py-2 text-sm font-semibold underline" to="/leaderboard?tab=championship">2027 Championship results by flight</Link>}
          {game && <details className="rounded-xl border bg-card px-4">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Game rules{game.teamType ? ` · ${game.teamType}` : ''}</summary>
            <div className="space-y-3 pb-4 text-sm leading-6 text-charcoal-600">
              <p className="whitespace-pre-line">{game.gameDescription || 'Your commissioner will share the rules before the round.'}</p>
              {game.sideGame && <div className="border-t pt-3"><p className="font-semibold text-forest-900">Side game · {game.sideGame}</p>{game.sideGameDescription && <p className="whitespace-pre-line">{game.sideGameDescription}</p>}</div>}
            </div>
          </details>}
        </section>}
        <section ref={historySection} aria-labelledby="season-summary-heading">
          <h2 id="season-summary-heading" className="mb-2 text-lg font-semibold">Your playing history</h2>
          {historyError && <p role="alert">History unavailable. Open a result below to try again.</p>}
          <div className="divide-y divide-border">
            <Link to="/results/history" className="flex min-h-11 items-center gap-2 py-2 text-sm font-medium">Rounds played <span className="ml-auto tabular-nums">{historyPending || historyError ? '—' : results.roundCount}</span><ChevronRight className="size-4" aria-hidden="true" /></Link>
            <Link to="/money" className="flex min-h-11 items-center gap-2 py-2 text-sm font-medium">Recorded winnings <span className="ml-auto tabular-nums">{historyPending || historyError || !player || awards.totalCents == null ? '—' : money(awards.totalCents / 100)}</span><ChevronRight className="size-4" aria-hidden="true" /></Link>
          </div>
        </section>
      </div>
    </div>
  </div>;
}
export default function MyWeekPage() {
  const { user, playerId, isDemo } = usePlayerSession();
  if (isDemo) return <MyWeekContent />;
  return <WeekProvider key={user.id + ':' + playerId}><MyWeekContent /></WeekProvider>;
}
