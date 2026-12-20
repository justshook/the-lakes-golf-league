import React from 'react';
import { Link } from 'react-router-dom';
import { useLeague } from '../LeagueContext';
import { schedule2027 } from '../lib/season-2027';
import { formatRoundDate } from '../lib/player-summary';

export default function SeasonSchedule() {
  const { weeks, getGameForWeek } = useLeague();
  if (!weeks.some(w => w.seasonWeek)) return null;
  return <details open={window.location.hash === "#season-2027" || undefined} className="rounded-2xl border bg-white" id="season-2027">
    <summary className="cursor-pointer px-5 py-4 font-semibold text-forest-950">2027 schedule · 20 weeks</summary>
    <div className="space-y-3 px-5 pb-4 text-sm">
      <p className="leading-6 text-charcoal-600">Weeks 1–16 are regular games. The Championship runs Weeks 17–19. Week 20 ends with Special Events Night and the awards dinner.</p>
      {schedule2027.map(item => {
        const week = weeks.find(w => w.seasonWeek === item.seasonWeek);
        const game = week ? getGameForWeek(week.id) : item.game;
        return <div key={item.seasonWeek} className="flex items-center justify-between gap-3 border-t pt-3">
          <div><p className="text-xs text-charcoal-600">Week {item.seasonWeek} · {formatRoundDate(week?.date || item.date)}</p>
            <p className="mt-1 font-semibold">{game?.gameName}</p></div>
          {week ? <Link className="shrink-0 py-2 underline" to={'/league?week='+week.id}>{week.weatherCancelled ? 'Cancelled' : 'View round'}</Link> :
            <span className="shrink-0 text-xs text-charcoal-600">Date pending</span>}
        </div>;
      })}
    </div>
  </details>;
}
