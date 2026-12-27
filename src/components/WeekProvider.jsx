import React, { useEffect, useMemo, useState } from 'react';
import { LeagueContext } from '../contexts/league';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { roundDetails } from '../lib/round-details';
import { readAllRows } from '../lib/pagination';
import { withWinnings } from '../lib/prizes';
import { supabase } from '../supabaseClient';

// The account request already contains rounds and the player's attendance.
// Keep this partial snapshot scoped to My Week. Other pages need full history.
export default function WeekProvider({ children }) {
  const { rounds, playerId, refreshProfile, refreshedAt } = usePlayerSession();
  const [roster, setRoster] = useState(null);
  const [history, setHistory] = useState(null);
  const [requested, setRequested] = useState(false);
  const schedule = useMemo(() => {
    const entries = Object.values(rounds).map(roundDetails);
    return { weeks: entries.map(e => e.week), weeklyGames: entries.map(e => e.game) };
  }, [rounds]);

  useEffect(() => {
    const check = () => {
      if (!document.hidden && Date.now() - refreshedAt > 60000) void refreshProfile();
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [refreshedAt, refreshProfile]);

  useEffect(() => {
    let active = true;
    readAllRows(supabase, 'league_public_players', { isCurrent: () => active })
      .then(result => { if (active) setRoster(result); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!requested) return;
    let active = true;
    const options = { filters: { player_id: playerId }, isCurrent: () => active };
    Promise.all(['player_scores', 'player_money'].map(table => readAllRows(supabase, table, options)))
      .then(([scores, money]) => {
        if (active) setHistory(scores.error || money.error ? { error: true }
          : { scores: scores.data, money: money.data });
      });
    return () => { active = false; };
  }, [requested, playerId]);

  const players = useMemo(() => withWinnings(roster?.data || [], history?.money || []), [roster, history]);
  return <LeagueContext.Provider value={{
    ...schedule, players, playerScores: history?.scores || emptyScores, refreshData: refreshProfile,
    rosterPending: !roster, rosterError: roster?.error,
    historyPending: !history, historyError: history?.error, requestHistory: setRequested,
  }}>{children}</LeagueContext.Provider>;
}
const emptyScores = [];
