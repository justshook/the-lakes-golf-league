import { readAllRows } from '../lib/pagination.js';

export async function loadLiveWeek(client, weekId, flags = false) {
  const tables = ['league_scorecards', 'league_round_participants', 'player_scores'];
  if (flags) tables.push('league_rounds');
  const results = await Promise.all(tables.map(table => readAllRows(client, table, { filters: { week_id: String(weekId) } })));
  const failure = results.find(result => result.error);
  if (failure) throw new Error(failure.error.message || 'Live scores could not load.');
  return { round: results[3]?.data[0], flags: results[3]?.data[0]?.flag_winners || {}, cards: results[0].data, participants: results[1].data, scores: results[2].data };
}

export async function changeScorecard(client, { weekId, action, asPlayer = null, partner = null, hole = null, gross = null, revision = null }) {
  const { data, error } = asPlayer != null
    ? await client.rpc('manage_late_card', { p_week_id: String(weekId), p_player: Number(asPlayer), p_action: action, p_hole: hole, p_gross: gross, p_revision: revision, p_partner: partner == null ? null : Number(partner) })
    : action === 'start' && partner != null
    ? await client.rpc('start_league_partner_card', { p_week_id: String(weekId), p_partner: Number(partner) })
    : await client.rpc('manage_league_scorecard', { p_week_id: String(weekId), p_action: action, p_hole: hole, p_gross: gross, p_revision: revision });
  if (error) throw new Error(error.message || 'Your score was not saved. Please retry.');
  return data;
}
