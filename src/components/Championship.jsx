import { prizes,priceList } from '../lib/prizes';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeague } from '../LeagueContext';
import { supabase } from '../supabaseClient';
import { championshipBoards } from '../lib/series';
import { pastCutoff } from '../lib/live-scoring';
import { formatRoundDate } from '../lib/player-summary';

export function FlightBoards({ flights, participants, players, previous, rows = [], week, final }) {
  const boards = championshipBoards(flights, players, previous, rows, week);
  const excluded = players.filter(p => participants.has(String(p.id)) && !flights?.[p.id]);
  return <section className="space-y-4 bg-cream-100 p-4">
    <h3 className="font-display text-xl font-semibold">{final ? 'Final results by flight' : 'Championship · Provisional standings'}</h3>
    {boards.map(flight => <section key={flight.id} className="overflow-hidden rounded-xl border bg-white">
      <h4 className="bg-forest-950 px-4 py-3 font-display text-lg text-cream-100">{flight.name}</h4>
      <div className="space-y-1 bg-forest-950 px-4 pb-3 text-sm text-cream-100">
        <p className="text-xs text-gold-300">Net {priceList(prizes[flight.id].net)} · Low gross ${prizes[flight.id].net[2]}</p>
        {!!flight.lowGross.length && <p className="break-words"><strong>{final ? 'Low gross' : 'Gross leader'} · {flight.lowGross[0].gross}</strong> · {flight.lowGross.map(e=>e.name).join(' & ')}</p>}
      </div>
      {!flight.entries.some(e => e.place) && <p className="p-4 text-sm">{final ? 'No qualifying finishers' : 'Awaiting two posted rounds'}</p>}
      {flight.entries.map(entry => {
        const podium = entry.place && entry.place <= 3;
        const title = final ? ['', 'Champion', 'Runner-up', 'Third place'][entry.place]
          : ['', 'First', 'Second', 'Third'][entry.place];
        return <div key={entry.key} className={'flex items-center gap-3 border-t px-3 py-3 ' + (entry.place === 1 ? 'bg-amber-50' : '')}>
          <strong className={'flex size-9 shrink-0 items-center justify-center rounded-full text-sm ' + (podium ? ['', 'bg-gold-300','bg-slate-200','bg-orange-100'][entry.place] : 'text-charcoal-600')}>{entry.rank}</strong>
          <div className="min-w-0 flex-1">
            {podium && <p className="text-xs font-semibold uppercase tracking-wide text-forest-800">{entry.rank.startsWith('T') ? 'Tied · ' : ''}{title}</p>}
            <p className="break-words text-sm font-semibold">{entry.name}</p>
            {entry.gross != null && <p className="text-xs text-forest-800">Gross {entry.gross}{flight.lowGross.some(e=>e.key===entry.key) && final && ' · Low gross'}</p>}
            <p className="mt-1 text-xs leading-5 text-charcoal-600">{entry.posted.map(({label,net}, i) => label + ' ' + net + (i === 2 ? ' (unused)' : '')).join(' · ') || 'No cards submitted'}</p>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <strong className="text-lg">{entry.value ?? entry.rounds.length + '/2'}</strong>
            <p className="text-xs text-charcoal-600">{entry.place ? '18-hole net' : final ? 'Incomplete' : 'Submitted'}</p>
          </div>
        </div>;
      })}
    </section>)}
    {!!excluded.length && <p className="text-sm leading-6"><strong>Ineligible for a flight</strong> · {excluded.map(p => p.name).join(', ')}</p>}
  </section>;
}

// Public standings read only official, submitted scores. Private hole cards stay behind sign-in.
export default function Championship({ rounds, flights }) {
  const { players, playerScores, weeks } = useLeague();
  const [snapshot, setSnapshot] = useState(null);
  const [stale, setStale] = useState(false);
  const dinner = weeks.find(w => w.seasonWeek === 20);
  const published = rounds.filter(w => ['published','finalized'].includes(w.status));
  const ids = published.map(w => w.id).join(',');
  const polling = published.some(w => w.status === 'published');
  useEffect(() => {
    setSnapshot(null);
    if (!supabase || !polling) return;
    let disposed = false, busy = false;
    async function update() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const {data, error} = await supabase.from('player_scores').select('player_id,week_id,net_score,gross_score').in('week_id',ids.split(','));
        if (error) throw error;
        if (!disposed) { setSnapshot(data); setStale(false); }
      } catch { if (!disposed) setStale(true); }
      finally { busy = false; }
    }
    update();
    const timer = setInterval(update,10000);
    window.addEventListener('focus',update);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus',update); };
  }, [ids,polling,playerScores]);
  const previous = published.map(week => ({week, scores: (snapshot ?? playerScores).filter(s => String(s.week_id) === String(week.id))}));
  const participants = new Set(published.flatMap(w => w.teeSheet.flatMap(slot => slot.players.map(String))));
  const schedule = [17,18,19].map(seasonWeek => rounds.find(w => w.seasonWeek === seasonWeek) || {seasonWeek});
  const last = rounds.find(w => w.seasonWeek === 19);
  const final = Boolean(last && (last.status === 'finalized' || pastCutoff(last)));
  return <section className="overflow-hidden rounded-2xl border bg-white">
    <header className="space-y-3 bg-forest-950 p-5 text-cream-100">
      <h2 className="font-display text-2xl font-semibold">2027 League Championship</h2>
      <p className="text-sm leading-6">The first two submitted nines count. Each flight pays three net places and one low-gross prize. The same player can win both. Ties share a place.</p>
      {schedule.map(w => <Link key={w.seasonWeek} className="flex flex-wrap justify-between gap-1 border-t border-white/15 pt-3 text-sm" to={w.id ? '/leaderboard?tab=weekly&week=' + w.id : '/rules#championship-rules'}>
        <strong>Week {w.seasonWeek} · {w.seasonWeek === 19 ? 'Makeup' : 'Round ' + (w.seasonWeek - 16)}</strong>
        <span>{w.weatherCancelled ? 'Cancelled' : formatRoundDate(w.date) || 'Date pending'}</span>
      </Link>)}
    </header>
    {stale && <p role="alert" className="p-4 text-sm">Couldn’t refresh. Showing the last saved scores.</p>}
    {flights ? <FlightBoards {...{flights,participants,players,previous,final}} /> :
      <p className="p-5 text-sm leading-6">Flights lock with the first Championship tee sheet. Only 2027 winnings from Weeks 1–16 count. A takes the top 12 eligible members, B the next 16 and C the rest.</p>}
    <p className="border-t p-4 text-sm leading-6">Scoring closes at 8 PM Central in Week 19. <Link className="font-semibold underline" to={dinner ? '/league?week=' + dinner.id : '/league#season-2027'}>Week 20 · Special Events Night &amp; Awards Dinner</Link>{dinner && ' on ' + formatRoundDate(dinner.date)} features a flag contest on every hole.</p>
  </section>;
}
