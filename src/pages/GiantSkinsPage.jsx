import React from 'react';
import { Link } from 'react-router-dom';
import { useLeague } from '../LeagueContext';
import { formatRoundDate } from '../lib/player-summary';

const nines = [
  { id: 'front-nine', title: 'Front nine', start: 0 },
  { id: 'back-nine', title: 'Back nine', start: 9 },
];

export default function GiantSkinsPage() {
  const { giantSkins, getPlayerById, weeks, playerScores } = useLeague();
  const recorded = giantSkins.filter(hole => hole.players?.length);
  const scoredWeeks = new Set(playerScores.filter(score => !score.is_team_score).map(score => String(score.week_id)));
  const latest = weeks.filter(week => week.date && scoredWeeks.has(String(week.id))).sort((a, b) => b.date.localeCompare(a.date))[0];

  return <div className="mx-auto max-w-5xl space-y-5">
    <header>
      <h1 className="page-heading">Giant Skins</h1>
      <p className="mt-2 text-sm text-charcoal-600">The season’s lowest score on each hole wins a giant skin. Winners share the pot.</p>
      {latest && <p className="mt-2 text-sm text-charcoal-600">Latest recorded individual round · {formatRoundDate(latest.date)}, {latest.date.slice(0, 4)}</p>}
    </header>
    <p className="text-sm">{recorded.length ? `${recorded.length} of 18 holes have a recorded low score.` : 'No giant skins have been recorded yet.'}</p>
    <nav aria-label="Jump to a nine" className="flex gap-4">{nines.map(nine => <a key={nine.id} href={'#' + nine.id} className="inline-flex min-h-11 items-center text-sm underline">{nine.title}</a>)}</nav>
    <div className="grid gap-4 sm:grid-cols-2">{nines.map(({ id, title, start }) => <section key={id} id={id} aria-labelledby={id + '-heading'} className="overflow-hidden rounded-2xl border bg-card">
      <h2 id={id + '-heading'} className="border-b bg-cream-200 px-4 py-3 font-display text-lg font-semibold">{title}</h2>
      <ol start={start + 1} className="divide-y">{giantSkins.slice(start, start + 9).map(hole => {
        const leaders = [...new Set((hole.players || []).map(player => String(player.playerId)))];
        return <li key={hole.number} className="grid grid-cols-[1fr_1.5fr] gap-3 p-4">
          <div><h3 className="font-semibold">Hole {hole.number}</h3><p className="text-sm text-charcoal-600">Par {hole.par}</p></div>
          {leaders.length > 0 && <div className="min-w-0 text-right">
            <p className="font-display text-2xl font-semibold text-forest-950">{hole.lowScore}</p>
            <p className="text-xs text-charcoal-600">{leaders.length > 1 ? 'Tied low' : 'Leader'}</p>
            <p className="mt-1 flex flex-wrap justify-end gap-x-2">{leaders.map(id => <Link key={id} className="inline-flex min-h-11 items-center break-words text-sm underline" to={`/players/${encodeURIComponent(id)}`}>{getPlayerById(id)?.name || 'League player'}</Link>)}</p>
          </div>}
          {leaders.length === 0 && recorded.length > 0 && <p className="self-center text-right text-sm text-charcoal-600">No low score yet</p>}
        </li>;
      })}</ol>
    </section>)}</div>
  </div>;
}
