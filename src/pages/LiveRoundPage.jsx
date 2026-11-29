import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { scoreEntryStatus } from '../lib/live-scoring';
import LiveScorecard from '../components/LiveScorecard';
import PlayerAccountGate from '../components/PlayerAccountGate';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';

export default function LiveRoundPage() { return <PlayerAccountGate><RoundContent /></PlayerAccountGate>; }
function RoundContent() {
  const { weekId } = useParams();
  const { weeks, weeklyGames, players, isLoading } = useLeague();
  const { playerId, isDemo, attendance } = usePlayerSession();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const week = weeks.find(w => String(w.id) === weekId);
  const status = scoreEntryStatus(week, { demo: isDemo });
  const live = useLiveWeek(week?.id, { poll: status === 'live' });
  const game = weeklyGames.find(g => String(g.weekId) === weekId);
  const card = live.cards.find(c => c.member_ids.some(id => String(id) === String(playerId)));
  const participant = live.participants.find(p => String(p.player_id) === String(playerId));
  const recorded = live.scores.some(s => String(s.player_id) === String(playerId));
  const out = attendance[weekId]?.status === 'out';
  const open = status === 'live' && !out;
  const teammates = (card?.member_ids || []).filter(id => String(id) !== String(playerId)).map(id => players.find(player => String(player.id) === String(id))?.name).filter(Boolean);
  const availability = !week ? ['Round unavailable', 'Choose a published round from your schedule.']
    : status === 'cancelled' ? ['Round cancelled', 'Check your schedule for the next round.']
    : out ? ['You’re marked unavailable', 'Contact the commissioner if your attendance has changed.']
    : status === 'upcoming' ? ['Scoring hasn’t opened', 'Scoring opens on the day of the published round.']
    : status !== 'live' ? ['Score entry closed', 'You can still check recorded results.']
    : !participant ? ['No tee-time assignment', 'You need a published assignment to score this round.']
    : ['Ready to tee off?', game?.teamType ? 'Enter one gross score per hole. Your teammates share this card.' : 'Enter your gross score after each hole. Handicap strokes are applied automatically.'];
  const resultsUrl = `/results?week=${encodeURIComponent(weekId)}`;
  async function start() { if (pending) return; setPending(true); setError(''); try { await live.mutate({ action: 'start' }); } catch (e) { setError(e.message); } finally { setPending(false); } }
  return <div className="mx-auto max-w-xl space-y-3 sm:space-y-5"><header><p className="text-sm text-charcoal-600">{week ? new Date(`${week.date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : 'League round'}{week && (week.nineHoles === "back" ? " · Back nine" : " · Front nine")}</p><h1 className="page-heading mt-1">{card?.submitted_at ? 'Your scorecard' : 'Live scoring'}</h1>{game?.gameName && <p className="text-sm text-charcoal-600">{game.gameName}</p>}</header>
    {(live.loading || isLoading) ? <p role="status">Loading your round…</p> : <>{live.error && <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm"><p>Live scores couldn’t refresh. {live.updatedAt ? 'Showing the last saved update.' : 'Please retry before starting.'}</p><Button variant="outline" className="mt-3" onClick={live.refresh}>Retry connection</Button></div>}
    {card ? <LiveScorecard key={`${weekId}:${card.entry_key}`} card={card} mutate={live.mutate} refresh={live.refresh} resultsUrl={resultsUrl} editable={open} teammateNames={teammates} /> : <Card className="content-card"><CardContent className="space-y-4 p-6"><h2 className="font-display text-2xl font-semibold">{recorded ? 'Your score is already recorded' : availability[0]}</h2><p className="text-sm leading-6 text-charcoal-600">{recorded ? 'This round is locked. You can view your final score in results.' : availability[1]}</p>{open && participant && !recorded && <Button className="w-full" disabled={pending || Boolean(live.error)} onClick={start}>{pending ? 'Starting…' : 'Start round'}</Button>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button asChild variant="outline" className="w-full"><Link to={resultsUrl}>View weekly leaderboard</Link></Button></CardContent></Card>}</>}
  </div>;
}
