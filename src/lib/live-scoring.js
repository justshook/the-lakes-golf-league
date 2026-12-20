import { gameRows } from './game-scoring.js';
import { courseHoles } from '../constants.js';

export const chicagoToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export const entryKey = participant => participant.team_id ? `team:${participant.team_id}` : `player:${participant.player_id}`;
export const formatToPar = value => value == null ? '—' : value === 0 ? 'E' : value > 0 ? `+${value}` : String(value);

export const maxHoleScore = hole => hole.par + 4;

export function pastCutoff(week, now = new Date()) {
  const today = chicagoToday(now);
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Boolean(week && (week.gameFormat || week.date >= '2027-01-01') &&
    (week.date < today || week.date === today && Number(hour) >= 20));
}

export function scoreEntryStatus(week, { demo = false, now = new Date(), today = chicagoToday(now) } = {}) {
  if (!week) return 'missing';
  if (week.weatherCancelled || week.status === 'cancelled') return 'cancelled';
  if (week.status === 'finalized') return 'final';
  if (week.status !== 'published' || (!demo && week.date > today)) return 'upcoming';
  if (!week.isScoringSupported || week.scoreSubmissionEnabled === false) return 'closed';
  if (!demo && pastCutoff(week, now)) return 'closed';
  return 'live';
}
export function currentResultsWeek(weeks, today = chicagoToday()) {
  const date = new Date(`${today}T12:00:00Z`);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const start = monday.toISOString().slice(0, 10), end = sunday.toISOString().slice(0, 10);
  const eligible = weeks.filter(w => !w.weatherCancelled && ['published', 'finalized'].includes(w.status)).sort((a, b) => a.date.localeCompare(b.date));
  return eligible.findLast(w => w.date >= start && w.date <= end && w.date <= today && w.status === 'published' && w.scoreSubmissionEnabled !== false)
    || eligible.findLast(w => w.date <= today) || eligible.find(w => w.date > today) || null;
}

// Use the frozen playing handicap directly, including team and plus handicaps.
export function allocateStrokes(handicap, holes) {
  if (!Number.isInteger(handicap) || !holes.length) throw new Error('A frozen playing handicap and course are required.');
  const direction = handicap < 0 ? -1 : 1;
  const order = holes.map((hole, i) => ({ i, index: hole.handicapIndex })).sort((a, b) => direction * (a.index - b.index));
  const ranks = new Map(order.map((hole, i) => [hole.i, i]));
  return holes.map((_, i) => direction * (Math.floor(Math.abs(handicap) / holes.length) + (ranks.get(i) < Math.abs(handicap) % holes.length ? 1 : 0)) || 0);
}

export function summarizeCard(card) {
  const strokes = allocateStrokes(Number(card.handicap_used), card.holes).map((n,i) => card.holes[i].sharedGross ? 0 : n);
  let gross = 0, net = 0, par = 0, thru = 0;
  card.holes.forEach((hole, i) => {
    const value = card.gross_scores[i];
    if (value == null) return;
    gross += value; net += value - strokes[i]; par += hole.par; thru++;
  });
  return { gross: thru ? gross : null, net: thru ? net : null, toPar: thru ? net - par : null, thru, strokes, complete: thru === card.holes.length };
}

export function weeklyLeaderboard(input) {
  const { week, game, players, participants = [], cards = [], scores = [], teams = [] } = input;
  if (week && game?.format) return gameRows({ ...input, closed: input.closed ?? (week.status === 'finalized' || pastCutoff(week)) }, summarizeCard);
  if (!week) return [];
  const sameWeek = row => String(row.week_id) === String(week.id);
  const names = new Map(players.map(player => [String(player.id), player.name]));
  const official = new Map(scores.filter(sameWeek).map(score => [String(score.player_id), score]));
  const frozen = new Map(participants.filter(sameWeek).map(participant => [String(participant.player_id), participant]));
  const live = new Map(cards.filter(sameWeek).flatMap(card => card.member_ids.map(id => [String(id), card])));
  const teamByPlayer = new Map(teams.flatMap(team => team.memberIds.map(id => [String(id), team])));
  const ids = new Set([...frozen.keys(), ...official.keys(), ...live.keys()]);
  const entries = new Map();

  for (const id of ids) {
    const score = official.get(id);
    const card = live.get(id);
    const team = teamByPlayer.get(id);
    const teamId = card?.team_id ?? frozen.get(id)?.team_id ?? (score?.is_team_score ? team?.teamId : null);
    const key = teamId ? 'team:' + teamId : 'player:' + id;
    const entry = entries.get(key) ?? { key, ids: new Set(), scores: [], card, isTeam: Boolean(teamId || score?.is_team_score) };
    entry.ids.add(id);
    if (teamId && team?.teamId === teamId) team.memberIds.forEach(member => entry.ids.add(String(member)));
    if (score) entry.scores.push(score);
    if (card) entry.card = card;
    entries.set(key, entry);
  }

  const start = week.nineHoles === 'back' ? 9 : 0;
  const totalPar = courseHoles.slice(start, start + 9).reduce((sum, hole) => sum + hole.par, 0);
  const rows = [...entries.values()].map(entry => {
    const { key, card, isTeam } = entry;
    const playerIds = [...entry.ids];
    const name = playerIds.map(id => names.get(id) || 'League player').join(' & ');
    const [score] = entry.scores;
    const mismatch = entry.scores.some(other => score.gross_score !== other.gross_score || score.net_score !== other.net_score);
    const summary = card ? summarizeCard(card) : {};
    return {
      key, playerId: playerIds[0], playerIds, name, card, team: isTeam,
      gross: mismatch ? null : score?.gross_score ?? summary.gross ?? null,
      net: mismatch ? null : score?.net_score ?? summary.net ?? null,
      toPar: mismatch ? null : score?.net_score != null ? score.net_score - totalPar : summary.toPar ?? null,
      thru: score ? 9 : summary.thru || 0,
      status: mismatch ? 'Needs commissioner review' : score || card?.submitted_at ? 'Submitted' : summary.complete ? 'Awaiting submission' : card ? 'In progress' : 'Not started',
    };
  }).sort((a, b) => (a.toPar ?? Infinity) - (b.toPar ?? Infinity) || b.thru - a.thru || a.name.localeCompare(b.name));
  let lastScore, rank;
  return rows.map((row, i) => {
    if (row.toPar == null) return { ...row, rank: '—' };
    if (row.toPar !== lastScore) rank = i + 1;
    lastScore = row.toPar;
    return { ...row, rank: rows.filter(other => other.toPar === row.toPar).length > 1 ? `T${rank}` : String(rank) };
  });
}
