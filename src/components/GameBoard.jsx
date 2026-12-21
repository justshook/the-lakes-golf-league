import { isIndividualPrize,roundPrizes } from '../lib/prizes';
import FlagResults from './FlagResults';
import React, { useState } from 'react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { weeklyLeaderboard, formatToPar, scoreEntryStatus, pastCutoff } from '../lib/live-scoring';
import { isCup, isMixed } from '../lib/game-rules';
import { ranked,roundComplete } from '../lib/game-scoring';
import { FlightBoards } from './Championship';
import { Link } from 'react-router-dom';
import { cupResults } from '../lib/series';
import { ScorecardTable } from './LiveScorecard';
import PlayerAccountGate from './PlayerAccountGate';

export function StandingsGame({ week, game }) {
  return <PlayerAccountGate allowAdmin><ConnectedBoard week={week} game={game} /></PlayerAccountGate>;
}
function ConnectedBoard({ week, game }) {
  const live = useLiveWeek(week.id, { poll: week.status === 'published' || week.status === 'finalized' });
  return <GameBoard week={week} game={game} live={live} />;
}

function CupBoard({ game, rows, previous, players, complete }) {
  const current = cupResults(game.matches || [], rows);
  const series = previous.map(input => cupResults(input.game.matches || [], weeklyLeaderboard({ ...input, players })));
  const points = current.points.map((n,i) => n + series.reduce((sum,round) => sum + round.points[i],0));
  const final = complete && series.every(round => round.results.every(r => r.finished));
  return <section className="divide-y">
    <div className="space-y-1 bg-forest-950 p-5 text-white">
      <h3 className="text-xs font-semibold uppercase tracking-wider">Ryder Cup · Combined points</h3>
      <p className="font-display text-2xl">Red {points[0]} – {points[1]} Blue</p>
      <p className="text-sm">This round · {current.points.join(' – ')}{final && (points[0] === points[1] ? ' · Tied' : ' · ' + (points[0] > points[1] ? 'Red' : 'Blue') + (series.length ? ' wins the Ryder Cup' : ' leads overall'))}</p>
    </div>
    {current.results.map(({ left, right, lead, thru, finished }, i) => <div key={i} className="space-y-1 p-4 text-sm">
      <p><strong>Red</strong> · {left?.name}</p><p><strong>Blue</strong> · {right?.name}</p>
      <p className="font-semibold text-forest-800">{complete && !finished ? 'Incomplete · No points' : !thru ? 'Not started' : !lead ? finished ? 'Halved · ½ each' : 'All square' :
        (lead > 0 ? 'Red' : 'Blue') + (finished ? ' wins · 1 point' : ' ' + Math.abs(lead) + ' up')}{!finished && thru > 0 ? ' · Thru ' + thru : ''}</p>
    </div>)}
  </section>;
}

function GameDetails({ row, players }) {
  return <div className="space-y-3 p-3">
    <div className="grid grid-cols-9 text-center text-xs tabular-nums">
      {row.details.map(h => <div key={h.number}>
        <div className="bg-cream-200 py-2">{h.number}</div>
        <div className={'py-2 font-semibold ' + (h.dropped ? 'text-charcoal-500 line-through' : '')}>{h.score ?? '–'}</div>
      </div>)}
    </div>
    {row.details.some(h => h.dropped) && <p className="text-xs">Crossed-out scores are discarded.</p>}
    {row.groupCards.map(card => <div key={card.entry_key} className="space-y-2">
      {row.groupCards.length > 1 && <h4 className="text-sm font-semibold">{players.find(p => String(p.id) === String(card.member_ids[0]))?.name}</h4>}
      <ScorecardTable card={card} />
    </div>)}
  </div>;
}

function ExtraResult({ rows, field, title }) {
  const eligible = rows.filter(row => row.finished && row[field] != null);
  if (!eligible.length) return null;
  const best = Math.min(...eligible.map(row => row[field]));
  return <p className="border-t p-4 text-sm"><strong>{title} · {best}</strong> · {eligible.filter(row => row[field] === best).map(row => row.name).join(', ')}</p>;
}

function GrossPlaces({rows, complete}) {
  const places=ranked(rows.filter(r=>r.finished && r.gross!=null).map(r=>({...r,value:r.gross})))
    .filter(r=>r.place<=2);
  return <section className="space-y-2 border-t bg-cream-100 p-4">
    <h3 className="font-display text-lg font-semibold">{complete?'Low gross results':'Low gross · Submitted cards'}</h3>
    {!places.length && <p className="text-sm">{complete?'No qualifying cards':'Waiting for submissions'}</p>}
    {places.map(row=><div key={row.key} className="flex items-center gap-3 text-sm">
      <strong className="w-6">{row.rank}</strong>
      <span className="min-w-0 flex-1 break-words">{row.name}</span><strong>{row.gross}</strong>
    </div>)}
  </section>;
}

function Positions({ rows, game, complete, players, playerId }) {
  const [expanded, setExpanded] = useState(null);
  const throwOut = game.format === 'throw-three';
  return <>
    <header className="flex items-center justify-between bg-forest-950 px-4 py-3 text-cream-100">
      <h3 className="font-display text-lg">{game.format === 'championship' ? 'This nine only' : complete ? 'Final places' : 'Live standings'}</h3>
      <span className="text-xs">{rows.filter(r => r.finished).length} of {rows.length} finished</span>
    </header>
    {isIndividualPrize(game) && <GrossPlaces rows={rows} complete={complete} />}
    {isIndividualPrize(game) && <h3 className="border-t px-4 pt-3 text-sm font-semibold">Net standings</h3>}
    <div className="grid grid-cols-[2rem_1fr_3rem_3rem] gap-2 px-4 py-2 text-xs font-semibold text-charcoal-600">
      <span>Pos</span><span>{game.teamType || game.format === 'pick' ? 'Team' : 'Player'}</span>
      <span className="text-right">{throwOut ? 'Best 6' : 'Score'}</span><span className="text-right">Thru</span>
    </div>
    {rows.map(row => <div className="border-t" key={row.key}>
      <div className={'grid grid-cols-[2rem_1fr_3rem_3rem] items-start gap-2 px-4 py-3 text-sm ' + (row.playerIds.includes(String(playerId)) ? 'bg-forest-900/5' : '')}>
        <span className={'flex size-8 items-center justify-center rounded-full text-xs font-semibold ' + (row.place && row.place <= 3 ? ['','bg-gold-300','bg-slate-200','bg-orange-100'][row.place] : '')}>{row.rank}</span>
        <div className="min-w-0 break-words">
          <p className="font-semibold">{row.name}</p>
          <p className="mt-1 text-xs text-charcoal-600">{row.status}{row.team && ' · Team'}</p>
          {row.card && <p className="mt-1 text-xs text-charcoal-600">Gross {row.gross ?? '—'} · Net {row.net ?? '—'}</p>}
          {row.groupCards.length > 0 && <button className="min-h-11 text-xs font-medium underline" aria-expanded={expanded === row.key} onClick={() => setExpanded(expanded === row.key ? null : row.key)}>{expanded === row.key ? 'Hide card' : 'View card'}</button>}
        </div>
        <div className="text-right tabular-nums"><span className="text-xl font-semibold">{row.value == null ? '—' : throwOut ? row.total : formatToPar(row.toPar)}</span>
          {!throwOut && row.total != null && <p className="text-xs text-charcoal-600">{row.total} net</p>}</div>
        <span className="pt-1 text-right">{row.finished ? 'F' : row.thru || '—'}</span>
      </div>
      {expanded === row.key && <GameDetails row={row} players={players} />}
    </div>)}
    {complete && ['2-person','4-person'].includes(game.format) && <ExtraResult rows={rows} field="gross" title="Low gross" />}
    {complete && game.format === 'tees' && <ExtraResult rows={rows} field="greenTotal" title="Low net on green tees" />}
    {complete && isMixed(game) && <ExtraResult rows={rows} field="worstTotal" title="Lowest worst-ball total" />}
  </>;
}

export default function GameBoard({ week, game, live }) {
  const { players, getPayoutLabel } = useLeague();
  const { playerId } = usePlayerSession();
  const complete = week.status === 'finalized' || pastCutoff(week) || roundComplete(live.participants, live.cards);
  const rows = weeklyLeaderboard({ week, game, players, ...live, closed: complete });
  const previous = live.previous || [];
  const awards = players.flatMap(p=>Object.entries(p.weeklyMoney?.[week.id] || {}).filter(([key])=>key.startsWith('Auto · ')).map(([key,amount])=>({
    id:p.id+key,name:p.name,label:getPayoutLabel(week.id,key),amount,
  }))).sort((a,b)=>a.label.localeCompare(b.label)||a.name.localeCompare(b.name));
  return <section className="overflow-hidden rounded-2xl border bg-white">
    <header className="space-y-2 p-4">
      <h2 className="font-display text-xl font-semibold">{game.gameName}</h2>
      {week.seasonWeek >= 17 && <Link className="inline-block text-sm font-semibold underline" to="/leaderboard?tab=championship">2027 Championship results by flight</Link>}
      <p className="text-sm leading-5">{game.gameDescription}</p>
      {week.seasonWeek && <p className="text-sm font-medium text-forest-800">{roundPrizes(game)}</p>}
      {live.error && <p role="alert" className="text-sm text-amber-800">Scores couldn’t refresh. {live.updatedAt ? 'Showing the last saved results.' : 'Retry to load results.'}</p>}
      {live.updatedAt && <p className="text-xs text-charcoal-600">Updated {live.updatedAt.toLocaleTimeString('en-US')} · {week.nineHoles === 'back' ? 'Back' : 'Front'} nine</p>}
    </header>
    {live.loading ? <p className="p-4" role="status">Loading results…</p> : !live.updatedAt ? null :
      isCup(game) ? <CupBoard game={game} rows={rows} previous={previous} players={players} complete={complete} /> :
      game.format === 'events' ? null : <>
        {game.format === 'championship' && <FlightBoards flights={game.flights} previous={previous} players={players} rows={rows}
          participants={new Set([...previous.flatMap(item => item.participants), ...live.participants].map(p => String(p.player_id)))}
          week={week} final={week.seasonWeek === 19 && complete} />}
        <Positions game={game} rows={rows} complete={complete} playerId={playerId} players={players} />
        <p className="border-t p-4 text-xs leading-5 text-charcoal-600">{game.format === 'throw-three' ? 'Places appear after six holes. All nine are required to finish.' : 'Score is relative to par for the counting balls. E means even par.'} Ties share a place. F means finished. {!complete && 'Submit by 8 PM Central. Only finished entries place when scoring closes.'}</p>
      </>}
    {!!awards.length && <section className="space-y-2 border-t p-4">
      <h3 className="font-semibold">Winnings credited</h3>
      {awards.map(a=><div key={a.id} className="flex justify-between gap-3 border-t pt-2 text-sm">
        <div className="min-w-0 break-words">{a.name}<p className="text-xs text-charcoal-600">{a.label}</p></div>
        <strong>${a.amount.toFixed(2)}</strong>
      </div>)}
    </section>}
    {live.updatedAt && scoreEntryStatus(week) !== 'upcoming' && <FlagResults week={week} game={game} winners={live.flags} refresh={live.refresh} />}
  </section>;
}
