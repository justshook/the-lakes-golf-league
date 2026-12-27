import { earlierRounds, isChampionshipWeek } from '../lib/series';
import { demoCards, demoScoresFromCards, demoKey } from '../demo/scorecards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLeague } from '../contexts/league';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { supabase, isDemoMode } from '../supabaseClient';
import { loadLiveWeek, changeScorecard } from '../services/live-scoring-service';
import { freezeParticipants, cardHoles, isMixed, isCup } from '../lib/game-rules';
import { entryKey, maxHoleScore } from '../lib/live-scoring';


const empty = { flags: {}, cards: [], participants: [], scores: [] };
export function useLiveWeek(weekId, { poll = true } = {}) {
  const { weeks, weeklyGames, players, playerScores, recordDemoScores, refreshData } = useLeague();
  const { playerId, user } = usePlayerSession();
  const [state, setState] = useState({ ...empty, loading: true, error: '', updatedAt: null });
  const request = useRef(0), busy = useRef(false);
  const demoSnapshot = useCallback(() => {
    const week = weeks.find(w => String(w.id) === String(weekId));
    const game = weeklyGames.find(g => String(g.weekId) === String(weekId));
    const participants = week ? freezeParticipants({ weekId, teeSheet: week.teeSheet, game, players }) : [];
    const cards = demoCards().filter(c => c.week_id === String(weekId));
    return { flags: JSON.parse(sessionStorage.getItem('flags:' + weekId) || '{}'), cards, participants, scores: playerScores.filter(s => String(s.week_id) === String(weekId)) };
  }, [weekId, weeks, weeklyGames, players, playerScores]);

  const refresh = useCallback(async () => {
    if (weekId == null || !user) { setState({ ...empty, loading: false, error: '', updatedAt: null }); return; }
    if (busy.current) return;
    const version = ++request.current;
    try {
      const week = weeks.find(w => String(w.id) === String(weekId));
      const game = weeklyGames.find(g => String(g.weekId) === String(weekId));
      const next = isDemoMode ? demoSnapshot() : await loadLiveWeek(supabase, weekId, Boolean(game?.format));
      if (version !== request.current) return false;
      if (next.round && (next.round.published_at !== week.publishedAt || next.round.status !== week.status)) {
        await refreshData({background:true});
        return false;
      }
      if (week && (isCup(game) || game?.format === 'championship')) {
        const include = isCup(game) ? isCup : g => g?.format === 'championship';
        next.previous = await Promise.all(earlierRounds(week, weeklyGames, weeks, include).filter(item => !isChampionshipWeek(week) || isChampionshipWeek(item.week)).map(async item => ({
          ...item, ...(isDemoMode ? {
            scores: playerScores.filter(s => String(s.week_id) === String(item.week.id)),
            cards: demoCards().filter(c => c.week_id === String(item.week.id)),
            participants: freezeParticipants({weekId:item.week.id, teeSheet:item.week.teeSheet, game:item.game, players}),
          } : await loadLiveWeek(supabase,item.week.id)),
        })));
      }
      if (version !== request.current) return false;
      setState({ ...next, loading: false, error: '', updatedAt: new Date() });
      return true;
    } catch (error) {
      if (version === request.current) setState(current => ({ ...current, loading: false, error: error.message }));
      return false;
    }
  }, [weekId, user?.id, demoSnapshot, weeks, weeklyGames, players, playerScores, refreshData]);
  useEffect(() => {
    setState({ ...empty, loading: true, error: '', updatedAt: null });
    refresh();
    const wake = () => { if (document.visibilityState !== 'hidden') refresh(); };
    if (!poll) return () => { request.current++; };
    const timer = setInterval(wake, 10000);
    // Coalesce saves from a shared hole. Polling covers offline clients,
    // suspended tabs and projects without a Realtime publication.
    let debounce;
    const channel = !isDemoMode && user && weekId != null && weeklyGames.some(g => String(g.weekId) === String(weekId) && g.format)
      ? supabase.channel('scores:' + weekId + ':' + crypto.randomUUID())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'league_scorecards', filter: 'week_id=eq.' + weekId },
          () => { clearTimeout(debounce); debounce = setTimeout(wake, 150); }).subscribe() : null;
    window.addEventListener('focus', wake); window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { request.current++; clearTimeout(debounce); if (channel) void supabase.removeChannel(channel); clearInterval(timer); window.removeEventListener('focus', wake); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [refresh, poll, weekId, weeklyGames, user]);

  const mutate = async input => {
    if (busy.current) throw new Error('Please wait for the current save.');
    busy.current = true; request.current++;
    const actorRequest = request.current;
    try {
      let card;
      if (isDemoMode) {
        const snapshot = demoSnapshot();
        const participant = snapshot.participants.find(p => String(p.player_id) === String(input.asPlayer ?? playerId));
        if (!participant) throw new Error('You are not assigned to this round.');
        const game = weeklyGames.find(g => String(g.weekId) === String(weekId));
        const cardKey = p => game.scoringMode === 'scramble' ? entryKey(p) : 'player:' + p.player_id;
        const key = cardKey(participant), all = demoCards();
        const peers = all.filter(c => c.week_id === String(weekId) && c.team_id === participant.team_id && c.entry_key !== key);
        card = all.find(c => c.week_id === String(weekId) && c.entry_key === key);
        if (input.action === 'start' && !card) {
          card = { week_id: String(weekId), entry_key: key, team_id: participant.team_id, member_ids: snapshot.participants.filter(p => cardKey(p) === key).map(p => p.player_id), handicap_used: participant.handicap_used, partner_id: input.partner ?? null, holes: cardHoles(game), gross_scores: Array.from({length:9}, (_,i) => isMixed(game) && i%3===1 ? peers[0]?.gross_scores[i] ?? null : null), revision: 0, submitted_at: null };
          all.push(card);
        } else if (input.action !== 'start') {
          if (!card || card.submitted_at) throw new Error('This scorecard is locked.');
          if (input.revision !== card.revision) throw new Error('This card changed. Reload it before trying again.');
          if (input.action === 'save') {
            const hole = card.holes[input.hole - 1];
            if (!hole || !Number.isInteger(input.gross) || input.gross < 1 || input.gross > maxHoleScore(hole)) throw new Error('Enter a valid score within the hole limit.');
            if (isMixed(game) && input.hole % 3 === 2 && input.gross !== card.gross_scores[input.hole - 1]) {
              if (peers.some(c => c.submitted_at)) throw new Error('A teammate has submitted. This scramble score is locked.');
              peers.forEach(c => { c.gross_scores[input.hole - 1] = input.gross; c.revision++; });
            }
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
