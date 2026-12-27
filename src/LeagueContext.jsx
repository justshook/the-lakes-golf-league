import { withWinnings, prizeEntries } from './lib/prizes';
import { gameRules, supported, freezeParticipants, isCup } from './lib/game-rules';
import { seedFlights, cupDraw, validateCupDraw, earlierRounds, alignCupPairs } from './lib/series';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, isDemoMode } from './supabaseClient';
import { usePlayerSession } from './contexts/PlayerSessionContext';
import { demoCards, demoScoresFromCards } from './demo/scorecards';
import { demoPlayers, demoWeeks, demoGames, demoScores, demoLedger } from './demo/league';
import { generateWeekSchedule, validateTeeSheet } from './lib/scheduler';
import { recordLedgerEntry as persistLedgerEntry, ledgerEntryFromRow } from './services/ledger-service';
import { normalizeLedgerEntry, reconcileLedger } from './lib/ledger';
import { readAllRows } from './lib/pagination';
import { createTeam, getPlayerTeam, getTeamsForWeek } from './lib/teams';
import { publishLeagueRound, submitPlayerScore, readableServiceError } from './lib/player-service';
import { generateSeasonWeeks, teeTimes, courseHoles, initialWeeklyGames, moneyCategories, SCHEDULE_FIXED_PARTNER, calculateFlights, calculateChampionshipStandings } from './constants';

const LeagueContext = createContext(null);
const same = (a, b) => String(a) === String(b);
const blank = () => ({ players: [], weeks: [], weeklyGames: [], playerScores: [], attendanceRows: [], ledgerEntries: [], giantSkins: courseHoles.map(h => ({ ...h, lowScore: null, players: [] })) });
const demo = () => ({ ...blank(), players: structuredClone(demoPlayers), weeks: structuredClone(demoWeeks), weeklyGames: structuredClone(demoGames), playerScores: [...structuredClone(demoScores), ...demoScoresFromCards(demoCards())], ledgerEntries: structuredClone(demoLedger) });
const gameFromRow = row => ({ weekId: row.week_id, gameName: row.game_name, gameDescription: row.game_description, teamType: row.team_type, handicapFormat: row.handicap_format, sideGame: row.side_game, sideGameDescription: row.side_game_description, manualNetEntry: row.manual_net_entry, noHandicap: row.no_handicap });

export function useLeague() {
  const context = useContext(LeagueContext);
  if (!context) throw new Error('useLeague must be inside LeagueProvider');
  return context;
}

export function LeagueProvider({ children, enabled = true }) {
  const session = usePlayerSession();
  const [state, setState] = useState(() => isDemoMode ? demo() : blank());
  const shouldLoad = Boolean(supabase && enabled && !session.loading);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [dataError, setDataError] = useState(null);
  const [ledgerError, setLedgerError] = useState(null);
  const recordDemoScores = (scores) => setState(current => ({
    ...current,
    playerScores: [...current.playerScores.filter(row => !scores.some(score => same(row.week_id, score.week_id) && same(row.player_id, score.player_id))), ...scores],
  }));
  const [selectedWeek, setSelectedWeek] = useState(isDemoMode ? demoWeeks[2].id : null);
  const [playerFilter, setPlayerFilter] = useState('all');
  const [leaderboardView, setLeaderboardView] = useState('season');
  const generation = useRef(0);
  const identity = useRef(session.user?.id);
  identity.current = session.user?.id;

  const refreshData = useCallback(async ({ background = false } = {}) => {
    if (!supabase) return;
    const request = ++generation.current;
    if (!background) setLoading(true);
    const tables = ['league_public_players', 'tee_sheets', 'player_money', 'player_scores', 'weekly_games', 'giant_skins', 'league_rounds'];
    if (session.isAdmin) tables.push('league_attendance', 'league_player_preferences');
    if (session.user && (session.playerId != null || session.isAdmin)) tables.push('league_ledger_entries');
    try {
      const [results, membership] = await Promise.all([
        Promise.all(tables.map(table => readAllRows(supabase, table, {
          pageSize: 1000, isCurrent: () => generation.current === request,
        }))),
        session.isAdmin ? supabase.rpc('schedule_members_2027') : null,
      ]);
      if (generation.current !== request) return;
      const errors = results.filter(result => result.error);
      setLedgerError(results[tables.indexOf('league_ledger_entries')]?.error ? 'Payment tracking could not load completely.' : null);
      // A failed later page must not turn missing history into lower scores,
      // winnings or balances. Publish a complete refresh or fail closed.
      if (errors.length) throw errors[0].error;
      const rows = Object.fromEntries(tables.map((table, i) => [table, results[i].data]));
      const next = blank();
      if (session.isAdmin) {
        if (membership.error) throw membership.error;
        next.members2027 = membership.data;
      }
      next.playerScores = rows.player_scores;
      next.players = withWinnings(rows.league_public_players.map(row => {
        const preference = rows.league_player_preferences?.find(p => same(p.player_id, row.id));
        return { id: row.id, name: row.name, handicap: row.handicap == null || row.handicap === '' || !Number.isFinite(Number(row.handicap)) ? null : Number(row.handicap), availability: preference?.availability ?? row.availability ?? [], type: row.type || 'full-time', cdgaId: '', weeksPlayed: new Set(next.playerScores.filter(s => same(s.player_id, row.id)).map(s => String(s.week_id))).size };
      }), rows.player_money);
      next.prizeVersion = JSON.stringify(rows.player_money);
      // Preserve historical week IDs and dates. Never seed or write during reads.
      next.weeks = generateSeasonWeeks().filter(week => rows.tee_sheets.some(s => same(s.week_id, week.id)) || rows.player_scores.some(s => same(s.week_id, week.id)) || rows.player_money.some(m => same(m.week_id, week.id))).map(week => {
        const row = rows.tee_sheets.find(s => same(s.week_id, week.id)) || {};
        return { ...week, teeSheet: row.tee_sheet || [], status: 'finalized', legacy: true, scoresEntered: row.scores_entered || false, moneyEntered: row.money_entered || false, weatherCancelled: row.weather_cancelled || false, scoreSubmissionEnabled: false };
      });
      next.weeklyGames = initialWeeklyGames.map(game => ({ ...game, ...(rows.weekly_games.find(g => same(g.week_id, game.weekId)) ? gameFromRow(rows.weekly_games.find(g => same(g.week_id, game.weekId))) : {}) }));
      for (const round of rows.league_rounds) {
        const game = { ...round.rule_snapshot, weekId: round.week_id };
        const week = { id: round.week_id, seasonWeek: game.seasonWeek, label: game.seasonWeek ? '2027 · Week ' + game.seasonWeek : undefined, publishedAt: round.published_at, gameFormat: game.format, date: round.date, nineHoles: game.nineHoles || 'front', status: round.status, teeSheet: round.tee_sheet || [], attendanceDeadline: round.attendance_deadline, scoreSubmissionEnabled: round.score_submission_enabled, weatherCancelled: round.status === 'cancelled', legacy: false };
        week.isScoringSupported = supported(game, week);
        next.weeks = next.weeks.filter(w => !same(w.id, week.id)); next.weeks.push(week);
        next.weeklyGames = next.weeklyGames.filter(g => !same(g.weekId, week.id)); next.weeklyGames.push(game);
      }
      next.weeks.sort((a, b) => a.date.localeCompare(b.date));
      next.attendanceRows = rows.league_attendance || [];
      next.ledgerEntries = (rows.league_ledger_entries || []).map(ledgerEntryFromRow);
      next.giantSkins = courseHoles.map(hole => {
        const row = rows.giant_skins.find(s => s.hole_number === hole.number);
        const players = row?.players?.length ? row.players : row?.player_id != null ? [{ playerId: row.player_id, weekId: row.week_id }] : [];
        return { ...hole, lowScore: row?.low_score || null, players };
      });
      setState(next);
      setDataError(null);
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
      setSelectedWeek(current => next.weeks.some(w => same(w.id, current)) ? current : next.weeks.find(w => w.date >= today)?.id ?? next.weeks.at(-1)?.id ?? null);
    } catch (error) {
      if (generation.current === request) {
        if (!background) setState(blank());
        setDataError(readableServiceError(error));
      }
    } finally { if (generation.current === request) setLoading(false); }
  }, [session.user?.id, session.playerId, session.isAdmin]);

  useEffect(() => {
    // Clear snapshots on identity changes, including failed or signed-out sessions.
    generation.current += 1;
    if (!isDemoMode) { setState(blank()); setLedgerError(null); }
    setDataError(null);
    // Keep the next data-dependent page gated until its own snapshot arrives.
    if (shouldLoad) refreshData();
    else setLoading(Boolean(supabase));
    return () => { generation.current += 1; };
  }, [refreshData, shouldLoad]);

  const isLoading = Boolean(supabase && enabled && (session.loading || loading));

  const hasPrizeRounds = state.weeks.some(w=>w.seasonWeek && ['published','finalized'].includes(w.status));
  useEffect(() => {
    if (!supabase || isDemoMode || !hasPrizeRounds) return;
    let disposed=false, busy=false;
    async function update() {
      if (busy || document.hidden) return;
      busy=true;
      const version=generation.current;
      const result=await readAllRows(supabase,'player_money');
      busy=false;
      if(disposed || result.error || version!==generation.current) return;
      const prizeVersion=JSON.stringify(result.data);
      setState(current=>current.prizeVersion===prizeVersion ? current
        : {...current,prizeVersion,players:withWinnings(current.players,result.data)});
    }
    const timer=setInterval(update,10000);
    window.addEventListener('focus',update);
    document.addEventListener('visibilitychange',update);
    return ()=>{disposed=true;clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
  },[hasPrizeRounds,session.user?.id]);

  const getPlayerById = id => state.players.find(p => same(p.id, id));
  const getGameForWeek = id => state.weeklyGames.find(g => same(g.weekId, id));
  const attendanceRows = [...state.attendanceRows.filter(row => !same(row.player_id, session.playerId)), ...Object.values(session.attendance || {})];
  const effectivePlayers = state.players.map(player => same(player.id, session.playerId) ? { ...player, availability: session.availability } : player);
  const playersForRound = week => !isDemoMode && week?.date?.startsWith('2027-')
    ? effectivePlayers.flatMap(player => {
        const type = state.members2027?.[player.id];
        return type ? [{ ...player, type }] : [];
      })
    : effectivePlayers;
  const requireAdmin = () => { if (!session.isAdmin) throw new Error('Commissioner access is required.'); };
  const generateDraft = (weekId, override) => {
    requireAdmin();
    const week = state.weeks.find(w => same(w.id, weekId));
    if (!week || week.legacy || !['draft', 'published'].includes(week.status)) throw new Error('This round cannot be scheduled.');
    if (state.playerScores.some(score => same(score.week_id, weekId))) throw new Error('Scores are already recorded. This tee sheet is locked.');
    if (!playersForRound(week).length) throw new Error('No paid players for this season. Refresh after registration.');
    const game = { ...(override || getGameForWeek(weekId)) };
    if (week.seasonWeek && !game.format) throw new Error('Choose a weekly game before generating the draw.');
    const options = { weekId, players: playersForRound(week), weeks: state.weeks, weeklyGames: state.weeklyGames, teeTimes, game, attendance: attendanceRows, fixedPartnerRule: isDemoMode ? null : SCHEDULE_FIXED_PARTNER };
    const draft = generateWeekSchedule(options);
    if (isCup(game)) {
      const previous = earlierRounds(week, state.weeklyGames, state.weeks, isCup);
      if (game.format === 'fourball' && previous.length) {
        draft.teeSheet = alignCupPairs(draft.teeSheet, previous, teeSheet => validateTeeSheet({ ...options, teeSheet }).valid,
          memberIds => createTeam({weekId, memberIds, game}));
        draft.teams = getTeamsForWeek({weekId, teeSheet:draft.teeSheet, game});
      }
      game.matches = cupDraw(game, draft.teeSheet, previous);
    }
    return { ...draft, game };
  };

  const publishDraft = async (weekId, draft) => {
    requireAdmin();
    const week = state.weeks.find(w => same(w.id, weekId));
    const game = { ...(draft.game || getGameForWeek(weekId)) };
    if (!week || week.legacy || !['draft', 'published'].includes(week.status) || state.playerScores.some(s => same(s.week_id, weekId))) throw new Error('This round is locked.');
    if (!supported(game, { ...week, nineHoles: game.nineHoles })) throw new Error('This round needs verified course and scoring rules before publishing.');
    const check = validateTeeSheet({ teeSheet: draft.teeSheet, players: playersForRound(week), teeTimes, attendance: attendanceRows, weekId, game, fixedPartnerRule: isDemoMode ? null : SCHEDULE_FIXED_PARTNER });
    if (!check.valid) throw new Error(check.errors.map(error => error.message).join(' '));
    if (draft.unscheduled?.length) throw new Error('Resolve unscheduled players before publishing.');
    const teams = getTeamsForWeek({ weekId, teeSheet: draft.teeSheet, game });
    if (teams.some(team => team.status !== 'complete')) throw new Error('Resolve incomplete teams before publishing.');
    const participants = freezeParticipants({ weekId, teeSheet: draft.teeSheet, game, players: state.players });
    if (game.format === 'championship') {
      game.flights = seedFlights(week, state.weeklyGames, state.weeks, playersForRound(week), state.playerScores);
      if (!Object.keys(game.flights).length) throw new Error('The Championship requires a season money list. Record pre-Championship winnings before publishing.');
    }
    if (isCup(game)) game.matches = validateCupDraw(game, draft.teeSheet, earlierRounds(week, state.weeklyGames, state.weeks, isCup));
    if (!isDemoMode) await publishLeagueRound(supabase, { weekId, teeSheet: draft.teeSheet, participants, ruleSnapshot: game });
    if (isDemoMode) {
      setState(current => ({ ...current,
        weeklyGames: current.weeklyGames.map(g => same(g.weekId, weekId) ? { ...game, weekId } : g),
        weeks: current.weeks.map(w => same(w.id, weekId) ? { ...w, gameFormat: game.format, nineHoles: game.nineHoles, teeSheet: draft.teeSheet, status: 'published' } : w) }));
      session.updateDemoRound?.({ ...week, status: 'published' });
    }
    else { await refreshData(); await session.refreshProfile(); }
  };

  const createRound = async ({ date, attendanceDeadline, format, nineHoles }) => {
    requireAdmin();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(new Date(attendanceDeadline).getTime())) throw new Error('Enter a round date and attendance deadline.');
    if (state.weeks.some(w => w.date === date)) throw new Error('A round already exists on that date.');
    const game = gameRules(format, nineHoles);
    if (!isDemoMode) {
      const { data, error } = await supabase.rpc('create_league_round', { p_date: date, p_attendance_deadline: attendanceDeadline, p_rule_snapshot: game });
      if (error) throw new Error(readableServiceError(error));
      await refreshData(); await session.refreshProfile();
      setSelectedWeek(data.week_id); return { ...data, id: data.week_id };
    } else {
      const id = date.replaceAll('-', '');
      setState(current => ({ ...current, weeks: [...current.weeks, { id, date, gameFormat: game.format, nineHoles, status: 'draft', teeSheet: [], attendanceDeadline, scoreSubmissionEnabled: true, legacy: false, isScoringSupported: true }].sort((a,b) => a.date.localeCompare(b.date)), weeklyGames: [...current.weeklyGames, { ...game, weekId: id }] }));
      setSelectedWeek(id);
      session.updateDemoRound?.({ id, date, status: 'draft', attendanceDeadline });
      return { id, date };
    }
  };

  const cancelRound = async weekId => {
    requireAdmin();
    const week = state.weeks.find(w => same(w.id, weekId));
    if (!week || week.legacy || week.status === 'finalized' || state.playerScores.some(s => same(s.week_id, weekId))) throw new Error('This round cannot be cancelled because it is historical or has scores.');
    if (!isDemoMode) { const { error } = await supabase.rpc('cancel_league_round', { p_week_id: String(weekId) }); if (error) throw new Error(readableServiceError(error)); }
    setState(current => ({ ...current, weeks: current.weeks.map(w => same(w.id, weekId) ? { ...w, status: 'cancelled', weatherCancelled: true } : w) }));
    if (!isDemoMode) await session.refreshProfile();
    else session.updateDemoRound?.({ ...week, status: 'cancelled' });
  };

  const submitScore = async score => {
    if (!session.playerId) throw new Error('Sign in with your league account.');
    if (isDemoMode) throw new Error('Score submission is available on your connected league. Demo scores are examples.');
    await submitPlayerScore(supabase, score); await refreshData();
  };

  const recordLedgerEntry = async entry => {
    requireAdmin();
    const actor = identity.current;
    let saved;
    if (isDemoMode) {
      saved = normalizeLedgerEntry(entry);
      reconcileLedger([...state.ledgerEntries.filter(e => same(e.playerId, saved.playerId)), saved], { playerId: saved.playerId });
    } else saved = await persistLedgerEntry(supabase, entry);
    if (identity.current !== actor) return saved;
    setState(current => ({ ...current, ledgerEntries: [...current.ledgerEntries.filter(e => e.id !== saved.id), saved] }));
    if (!isDemoMode && saved.type === 'award' && saved.reference?.startsWith('league-round:')) await refreshData({background:true});
    return saved;
  };

  const formatDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const formatShortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // Championship IDs 18–20 belong to the archived 2026 season. Future awards
  // and rounds must never silently move those historical players between flights.
  const archivedWeekIds = new Set(generateSeasonWeeks().map(week => String(week.id)));
  const championshipPlayers = state.players.map(player => {
    const weeklyMoney = Object.fromEntries(Object.entries(player.weeklyMoney || {}).filter(([weekId]) => archivedWeekIds.has(String(weekId))));
    return { ...player, weeklyMoney, totalMoney: Object.values(weeklyMoney).reduce((total, entries) => total + Object.values(entries).reduce((sum, amount) => sum + Number(amount || 0), 0), 0), weeksPlayed: Object.keys(weeklyMoney).length };
  });
  const flightAssignments = calculateFlights(championshipPlayers);
  const getTeammatesForWeek = (playerId, weekId) => getPlayerTeam({ playerId, weekId, teeSheet: state.weeks.find(w => same(w.id, weekId))?.teeSheet || [], game: getGameForWeek(weekId) });
  const getPayoutLabel = (_weekId, key) => moneyCategories.find(category => category.id === key)?.name || key.replace(/^Auto · /,'');

  return <LeagueContext.Provider value={{ ...state, ledgerEntries: [...state.ledgerEntries,...prizeEntries(state.players,state.weeks,session)], playersForRound, attendanceRows, isLoading, dataError, selectedWeek, setSelectedWeek, playerFilter, setPlayerFilter, leaderboardView, setLeaderboardView, refreshData, generateDraft, publishDraft, createRound, cancelRound, submitScore, recordLedgerEntry, ledgerError,
    ledgerTrackingComplete: isDemoMode, getPlayerById, getGameForWeek, getTeamTypeForWeek: id => getGameForWeek(id)?.teamType || null, getTeammatesForWeek, getPayoutLabel, formatDate, formatShortDate,
    filteredPlayers: state.players.filter(p => playerFilter === 'all' || p.type === playerFilter), sortedByMoney: [...state.players].sort((a,b) => b.totalMoney - a.totalMoney), getPlayerFlight: id => flightAssignments[id] || null,
    recordDemoScores,
    championshipStandings: calculateChampionshipStandings(championshipPlayers, state.playerScores, flightAssignments),
    getWeekPayouts: () => [], payoutEntryKey: payout => payout.key || payout.category,
    getWeeklyMoneyTotal: weekId => state.players.reduce((sum,p) => sum + Object.values(p.weeklyMoney?.[weekId] || {}).reduce((a,b) => a + Number(b), 0), 0),
    isAdminAuthenticated: session.isAdmin,
  }}>{children}</LeagueContext.Provider>;
}
