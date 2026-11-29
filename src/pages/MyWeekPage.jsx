import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Flag, MapPin, UsersRound, Trophy, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import PlayerAccountGate from '../components/PlayerAccountGate';
import AttendanceControl from '../components/AttendanceControl';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { scoreEntryStatus } from '../lib/live-scoring';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { getPlayerTeam } from '../lib/teams';
import { summarizePlayerResults, summarizePlayerAwards } from '../lib/player-summary';

const sameId = (a, b) => String(a) === String(b);
const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
function MyWeekContent() {
  const { players = [], weeks = [], weeklyGames = [], playerScores = [] } = useLeague();
  const { playerId, profile, isDemo, attendance = {}, rounds = {} } = usePlayerSession();
  const player = players.find(item => sameId(item.id, playerId));
  const name = player?.name || profile?.name || profile?.display_name || 'Player';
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
  const teammates = (assignment?.teammates || []).map(id => players.find(item => sameId(item.id, id))).filter(Boolean);
  const group = (slot?.players || []).map(id => players.find(item => sameId(item.id, id))).filter(Boolean);
  const results = summarizePlayerResults({ playerId, scores: playerScores, weeks, games: weeklyGames });
  const awards = summarizePlayerAwards(player, weeks);
  const date = week ? new Date(`${week.date}T12:00:00`) : null;
  const dateLabel = date?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const scoreRecorded = playerScores.some(score => sameId(score.player_id, playerId) && sameId(score.week_id, week?.id));
  const scoringWeek = [...weeks].sort((a, b) => b.date.localeCompare(a.date)).find(candidate =>
    scoreEntryStatus(candidate, { demo: isDemo, today }) === 'live'
    && attendance[String(candidate.id)]?.status !== 'out'
    && candidate.teeSheet?.some(group => group.players?.some(id => sameId(id, playerId)))
  );
  const { cards } = useLiveWeek(scoringWeek?.id, { poll: false });
  const scorecard = cards.find(card => card.member_ids.some(id => sameId(id, playerId)));
  const officialScore = playerScores.some(score => sameId(score.player_id, playerId) && sameId(score.week_id, scoringWeek?.id));
  const scoreDestination = officialScore && !scorecard ? `/results?week=${scoringWeek?.id}` : `/round/${scoringWeek?.id}`;
  const scoreAction = officialScore && !scorecard ? 'View recorded result' : scorecard?.submitted_at ? 'View submitted scorecard' : scorecard ? 'Resume round' : 'Start round';

  return <div className="mx-auto max-w-5xl space-y-6 sm:space-y-7">
    <header className="flex items-start justify-between gap-3"><div className="space-y-1.5"><h1 className="page-heading">My week</h1><p className="text-sm text-charcoal-600">{week ? name : 'No upcoming rounds on the schedule.'}</p></div><Button asChild variant="outline" className="h-11 shrink-0 rounded-full px-3 text-xs"><Link to="/profile">My profile<ChevronRight className="ml-1 size-3.5" aria-hidden="true" /></Link></Button></header>
    {cancelled && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>{new Date(`${cancelled.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} is cancelled.</strong> {week ? 'The next scheduled round is below.' : 'No later round is scheduled yet.'} <Link className="underline" to="/schedule">View schedule</Link></div>}
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
      <div className="space-y-5">
        <Card className="overflow-hidden rounded-[20px] border-0 bg-forest-950 text-cream-100 shadow-none"><CardContent className="p-0">
          <div className="relative overflow-hidden p-6 sm:p-7"><div aria-hidden="true" className="pointer-events-none absolute -right-12 top-16 size-56 rounded-full border border-white/[0.07]" /><div aria-hidden="true" className="pointer-events-none absolute -right-6 top-24 size-44 rounded-full border border-white/[0.07]" />
            <div className="relative space-y-5"><div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-300">{week ? `Next round · ${week.label || new Date(`${week.date}T12:00:00`).getFullYear()}` : 'The season'}</span><Flag className="size-5 text-gold-400" strokeWidth={1.5} /></div>
              <div><p className="text-sm text-cream-200/80">{dateLabel || 'No upcoming round'}</p><h2 className="mt-1.5 font-display text-[clamp(2.2rem,10vw,3rem)] font-semibold leading-tight tracking-tight sm:text-6xl">{isOut ? 'Taking a week off.' : slot?.time || (week ? 'Tee time pending' : 'Season schedule complete')}</h2><div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-cream-200/80"><span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" />Arlington Lakes</span>{week && <span>{week.nineHoles === 'back' ? 'Back nine · Holes 10–18' : 'Front nine · Holes 1–9'}</span>}</div></div>
              {teammates.length > 0 && <p className="text-sm">Playing with {teammates.map(member => member.name).join(', ')}</p>}
              {scoringWeek && <Button asChild className="w-full bg-cta-500 text-forest-950 hover:bg-cta-400 sm:w-auto"><Link to={scoreDestination}>{scoreAction}{!sameId(scoringWeek.id, week?.id) && ` · ${new Date(scoringWeek.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}<ArrowRight className="size-4" /></Link></Button>}
              {week && <div className="border-t border-white/15 pt-4"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-gold-300">This week’s game</p><p className="mt-1 text-lg font-semibold">{game?.gameName || 'Game to be announced'}</p>{!isOut && !slot && <p className="mt-2 text-xs leading-5 text-cream-200/70">{published ? 'The tee sheet is published, but you do not have an assignment. Contact the commissioner if you expect to play.' : 'Your tee time will appear once the schedule is published.'}</p>}</div>}
            </div>
          </div>
          {week && <div className="bg-cream-100 p-5 text-foreground sm:px-7"><AttendanceControl week={week} assigned={Boolean(slot)} /></div>}
        </CardContent></Card>

        {week && scoreRecorded && <div className="flex items-center gap-2 rounded-xl bg-forest-900/5 p-4 text-sm text-forest-900"><CheckCircle2 className="size-4" />Your score is recorded. <Link to="/results" className="ml-auto text-xs font-semibold underline">View</Link></div>}
        {week && !isOut && slot && <Card className="content-card"><CardContent className="p-5 sm:p-6"><div className="mb-4 flex items-center justify-between"><h2 className="text-base font-semibold">Your group</h2><UsersRound className="size-4 text-charcoal-600" /></div>
          <div className="divide-y divide-border">{group.map(member => { const self = sameId(member.id, playerId); const partner = teammates.some(person => sameId(person.id, member.id)); return <div key={member.id} className="flex min-h-[62px] items-center gap-3 py-2"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cream-200 text-[11px] font-semibold text-forest-950">{member.name.split(' ').slice(0, 2).map(part => part[0]).join('')}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{member.name}{self && <span className="ml-1 text-charcoal-600">(you)</span>}</p><p className="text-xs text-charcoal-600">{partner ? 'Your teammate' : self ? 'Ready for Monday' : 'In your foursome'}</p></div>{partner && <Badge variant="secondary" className="border-0 bg-forest-900/10 text-xs text-forest-900">Partner</Badge>}</div>; })}</div>
          {assignment?.isIncomplete && <p className="mt-3 text-xs leading-5 text-charcoal-600">Your commissioner is filling the remaining place on your team.</p>}
          <Button asChild variant="outline" className="mt-4 w-full"><Link to={`/league?week=${encodeURIComponent(week.id)}#my-group`}>View tee sheet <ArrowRight className="size-4" /></Link></Button>
        </CardContent></Card>}
      </div>
      <div className="space-y-5">
        {week && game && <Card className="content-card"><CardContent className="space-y-3 p-5 sm:p-6"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">The game plan</h2>{game.teamType && <Badge variant="secondary" className="border-0 text-xs">{game.teamType}</Badge>}</div><p className="whitespace-pre-line text-sm leading-6 text-charcoal-600">{game.gameDescription || 'Your commissioner will share the rules before the round.'}</p>{game.sideGame && <div className="border-t pt-3"><p className="text-xs font-semibold text-forest-900">Side game · {game.sideGame}</p>{game.sideGameDescription && <p className="mt-1 text-xs leading-5 text-charcoal-600">{game.sideGameDescription}</p>}</div>}</CardContent></Card>}
        <section aria-labelledby="season-summary-heading"><div className="mb-3 flex items-center justify-between"><h2 id="season-summary-heading" className="text-base font-semibold">Your playing history</h2><Link to="/results/history" className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-forest-900">View results<ChevronRight className="size-3.5" /></Link></div><div className="grid grid-cols-2 gap-3"><Card className="content-card"><CardContent className="p-4 sm:p-5"><Trophy className="mb-3 size-4 text-gold-600" /><p className="text-xs text-charcoal-600">Recorded winnings</p><p className="mt-1 font-display text-3xl font-semibold text-forest-950">{awards.totalCents == null ? '—' : money(awards.totalCents / 100)}</p><Link to="/money" className="mt-1 inline-flex min-h-11 items-center text-[11px] text-charcoal-600">View money details <ChevronRight className="ml-1 size-3" /></Link></CardContent></Card><Card className="content-card"><CardContent className="p-4 sm:p-5"><CalendarDays className="mb-3 size-4 text-forest-900" /><p className="text-xs text-charcoal-600">Rounds recorded</p><p className="mt-1 font-display text-3xl font-semibold text-forest-950">{results.roundCount}</p><p className="mt-4 text-[11px] leading-5 text-charcoal-600">Individual + team rounds</p></CardContent></Card></div></section>
        <Card className="content-card bg-cream-200/50"><CardContent className="p-5"><div className="flex items-start gap-3"><CalendarDays className="mt-1 size-5 shrink-0 text-forest-900" /><div className="flex-1"><h2 className="text-sm font-semibold">A Monday you can’t make?</h2><p className="mt-1 text-xs leading-5 text-charcoal-600">Mark time off in advance and keep your tee-time availability up to date.</p><Button asChild variant="link" className="-ml-3 mt-1 px-3 text-xs"><Link to="/schedule">Manage my schedule<ArrowRight className="size-3.5" /></Link></Button></div></div></CardContent></Card>
      </div>
    </div>
  </div>;
}
export default function MyWeekPage() { return <PlayerAccountGate><MyWeekContent /></PlayerAccountGate>; }
