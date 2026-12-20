import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { scoreEntryStatus, pastCutoff } from '../lib/live-scoring';
import LiveScorecard from '../components/LiveScorecard';
import PlayerAccountGate from '../components/PlayerAccountGate';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';

export default function LiveRoundPage() { return <PlayerAccountGate allowAdmin><RoundContent /></PlayerAccountGate>; }
function RoundContent() {
  const { weekId } = useParams();
  const { weeks, weeklyGames, players, isLoading } = useLeague();
  const { playerId: self, isAdmin, isDemo, attendance } = usePlayerSession();
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const [pick, setPick] = useState(null);
  const partner = pick?.weekId === weekId ? pick.id : '';
  const week = weeks.find(w => String(w.id) === weekId);
  const [params] = useSearchParams();
  const asPlayer = isAdmin && pastCutoff(week) ? params.get('player') : null;
  const playerId = asPlayer || self;
  const mutate = input => live.mutate({ ...input, asPlayer });
  const status = asPlayer && week?.status === 'published' ? 'live' : scoreEntryStatus(week, { demo: isDemo });
  const live = useLiveWeek(week?.id, { poll: status === 'live' });
  const game = weeklyGames.find(g => String(g.weekId) === weekId);
  const match = game?.matches?.find(pair => pair.flat().some(id => String(id) === String(playerId)));
  const card = live.cards.find(c => c.member_ids.some(id => String(id) === String(playerId)));
  const participant = live.participants.find(p => String(p.player_id) === String(playerId));
  const recorded = live.scores.some(s => String(s.player_id) === String(playerId));
  const out = !asPlayer && attendance[weekId]?.status === 'out';
  const open = status === 'live' && !out;
  const teammates = (card?.member_ids || []).filter(id => String(id) !== String(playerId)).map(id => players.find(player => String(player.id) === String(id))?.name).filter(Boolean);
  const availability = !week ? ['Round unavailable', 'Choose a published round from your schedule.']
    : status === 'cancelled' ? ['Round cancelled', 'Check your schedule for the next round.']
    : out ? ['You’re marked unavailable', 'Contact the commissioner if your attendance has changed.']
    : status === 'upcoming' ? ['Scoring hasn’t opened', 'Scoring opens on the day of the published round.']
    : status !== 'live' ? ['Score entry closed', 'You can still check recorded results.']
    : !participant ? ['No tee-time assignment', 'You need a published assignment to score this round.']
    : ['Ready to tee off?', game?.scoringMode === 'scramble' ? 'Enter one gross score per hole. Your teammates share this card.' : 'Enter your gross score after each hole. Handicap strokes are applied automatically.'];
  const resultsUrl = `/results?week=${encodeURIComponent(weekId)}`;
  async function start() { if (pending) return; setPending(true); setError(''); try { await mutate({ action: 'start', partner: game?.format === 'pick' ? partner : null }); } catch (e) { setError(e.message); } finally { setPending(false); } }
  return <div className="mx-auto max-w-xl space-y-3 sm:space-y-5"><header><p className="text-sm text-charcoal-600">{week ? new Date(`${week.date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : 'League round'}{week && (week.nineHoles === "back" ? " · Back nine" : " · Front nine")}</p><h1 className="page-heading mt-1">{card?.submitted_at ? 'Your scorecard' : 'Live scoring'}</h1>{game?.gameName && <p className="text-sm text-charcoal-600">{game.gameName}</p>}</header>
    {match && <div className="rounded-lg bg-cream-100 p-3 text-sm">{match.map((unit,i) => <p key={i}><strong>{i ? 'Blue' : 'Red'}</strong> · {unit.map(id => players.find(p => String(p.id) === String(id))?.name).join(' & ')}</p>)}</div>}
    {card?.partner_id && <p className="text-sm">Your pick · {players.find(p => String(p.id) === String(card.partner_id))?.name}</p>}
    {asPlayer && <p className="rounded-lg bg-amber-100 p-3 text-sm font-semibold">Commissioner entry for {players.find(p => String(p.id) === asPlayer)?.name}</p>}
    {game?.format && !asPlayer && !card?.submitted_at && <p className="text-xs">Submit by 8 PM Central. Only commissioners can enter late scores.</p>}
    {(live.loading || isLoading) ? <p role="status">Loading your round…</p> : <>{live.error && <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm"><p>Live scores couldn’t refresh. {live.updatedAt ? 'Showing the last saved update.' : 'Please retry before starting.'}</p><Button variant="outline" className="mt-3" onClick={live.refresh}>Retry connection</Button></div>}
    {card ? <LiveScorecard game={game} key={`${weekId}:${card.entry_key}`} card={card} mutate={mutate} refresh={live.refresh} resultsUrl={resultsUrl} editable={open} teammateNames={teammates} /> : <Card className="content-card"><CardContent className="space-y-4 p-6"><h2 className="font-display text-2xl font-semibold">{recorded ? 'Your score is already recorded' : availability[0]}</h2><p className="text-sm leading-6 text-charcoal-600">{recorded ? 'This round is locked. You can view your final score in results.' : availability[1]}</p>{game?.format && <p className="text-sm">{game.gameDescription}</p>}
      {game?.format === 'pick' && open && participant && !recorded && <label className="block text-sm">Pick your partner · Locks when you start
        <select className="mt-2 block min-h-11 w-full rounded-lg border px-2" value={partner} onChange={e => setPick({weekId,id:e.target.value})}>
          <option value="">Select a player</option>
          {players.filter(p => String(p.id) !== String(playerId) && live.participants.some(item => String(item.player_id) === String(p.id))).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>}
      {open && participant && !recorded && <Button className="w-full" disabled={pending || Boolean(live.error) || (game?.format === 'pick' && !partner)} onClick={start}>{pending ? 'Starting…' : 'Start round'}</Button>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button asChild variant="outline" className="w-full"><Link to={resultsUrl}>View weekly leaderboard</Link></Button></CardContent></Card>}</>}
  </div>;
}
