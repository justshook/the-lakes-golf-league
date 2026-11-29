import { demoCards, demoScoresFromCards, demoKey } from '../demo/scorecards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { supabase, isDemoMode } from '../supabaseClient';
import { loadLiveWeek, changeScorecard } from '../services/live-scoring-service';
import { calc9HoleHandicap, calcTeamHandicap, courseHoles } from '../constants';
import { entryKey, maxHoleScore } from '../lib/live-scoring';
import { getTeamsForWeek } from '../lib/teams';

const empty = { cards: [], participants: [], scores: [] };
export function useLiveWeek(weekId, { poll = true } = {}) {
  const { weeks, weeklyGames, players, playerScores, recordDemoScores, refreshData } = useLeague();
  const { playerId, user } = usePlayerSession();
  const [state, setState] = useState({ ...empty, loading: true, error: '', updatedAt: null });
  const request = useRef(0), busy = useRef(false);
  const demoSnapshot = useCallback(() => {
    const week = weeks.find(w => String(w.id) === String(weekId));
    const game = weeklyGames.find(g => String(g.weekId) === String(weekId));
    const teams = getTeamsForWeek({ weekId, teeSheet: week?.teeSheet || [], game });
    const participants = (week?.teeSheet || []).flatMap(slot => slot.players.map(id => {
      const team = teams.find(t => t.memberIds.includes(id));
      const handicaps = (team?.memberIds || [id]).map(pid => calc9HoleHandicap(players.find(p => p.id === pid)?.handicap));
      return { week_id: String(weekId), player_id: id, team_id: team?.teamId || null, handicap_used: team ? calcTeamHandicap(handicaps, 'scramble') : handicaps[0] };
    }));
    const cards = demoCards().filter(c => c.week_id === String(weekId));
    return { cards, participants, scores: playerScores.filter(s => String(s.week_id) === String(weekId)) };
  }, [weekId, weeks, weeklyGames, players, playerScores]);

  const refresh = useCallback(async () => {
    if (weekId == null || !user) { setState({ ...empty, loading: false, error: '', updatedAt: null }); return; }
    if (busy.current) return;
    const version = ++request.current;
    try {
      const next = isDemoMode ? demoSnapshot() : await loadLiveWeek(supabase, weekId);
      if (version !== request.current) return false;
      setState({ ...next, loading: false, error: '', updatedAt: new Date() });
      return true;
    } catch (error) {
      if (version === request.current) setState(current => ({ ...current, loading: false, error: error.message }));
      return false;
    }
  }, [weekId, user?.id, demoSnapshot]);
  useEffect(() => {
    setState({ ...empty, loading: true, error: '', updatedAt: null });
    refresh();
    const wake = () => { if (document.visibilityState !== 'hidden') refresh(); };
    if (!poll) return () => { request.current++; };
    const timer = setInterval(wake, 10000);
    window.addEventListener('focus', wake); window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { request.current++; clearInterval(timer); window.removeEventListener('focus', wake); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [refresh, poll]);

  const mutate = async input => {
    if (busy.current) throw new Error('Please wait for the current save.');
    busy.current = true; request.current++;
    const actorRequest = request.current;
    try {
      let card;
      if (isDemoMode) {
        const snapshot = demoSnapshot();
        const participant = snapshot.participants.find(p => String(p.player_id) === String(playerId));
        if (!participant) throw new Error('You are not assigned to this round.');
        const key = entryKey(participant), all = demoCards();
        card = all.find(c => c.week_id === String(weekId) && c.entry_key === key);
        if (input.action === 'start' && !card) {
          card = { week_id: String(weekId), entry_key: key, team_id: participant.team_id, member_ids: snapshot.participants.filter(p => entryKey(p) === key).map(p => p.player_id), handicap_used: participant.handicap_used, holes: courseHoles.slice(0, 9), gross_scores: Array(9).fill(null), revision: 0, submitted_at: null };
          all.push(card);
        } else if (input.action !== 'start') {
          if (!card || card.submitted_at) throw new Error('This scorecard is locked.');
          if (input.revision !== card.revision) throw new Error('This card changed. Reload it before trying again.');
          if (input.action === 'save') {
            const hole = card.holes[input.hole - 1];
            if (!hole || !Number.isInteger(input.gross) || input.gross < 1 || input.gross > maxHoleScore(hole)) throw new Error('Enter a valid score within the hole limit.');
            card.gross_scores[input.hole - 1] = input.gross;
          }
          if (input.action === 'submit') {
            if (card.gross_scores.some(s => s == null)) throw new Error('Complete all nine holes.');
            if (card.gross_scores.some((score, index) => score > maxHoleScore(card.holes[index]))) throw new Error('Correct scores over the hole limit before submitting.');
            card.submitted_at = new Date().toISOString();
          }
          card.revision++;
        }
        sessionStorage.setItem(demoKey, JSON.stringify(all));
        if (input.action === 'submit') recordDemoScores(demoScoresFromCards([card]));
      } else card = await changeScorecard(supabase, { ...input, weekId });
      if (request.current === actorRequest) setState(current => ({ ...current, cards: [...current.cards.filter(c => c.entry_key !== card.entry_key), card], error: '', updatedAt: new Date() }));
      if (input.action === 'submit' && !isDemoMode) void refreshData({ background: true });
      return card;
    } finally { busy.current = false; }
  };
  return { ...state, refresh, mutate };
}
