import { isMixed, holesFor, supported } from './game-rules.js';
import { getTeamsForWeek } from './teams.js';

const sum = values => values.reduce((total, n) => total + n, 0);
const ascending = (a, b) => a - b;
const same = (a, b) => String(a) === String(b);

// A rank is shared only by entries with the same competition score. Display
// order within a tie never changes the places awarded.
export function ranked(rows) {
  const sorted = [...rows].sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity) ||
    b.thru - a.thru || a.name.localeCompare(b.name));
  let place;
  return sorted.map((row, i) => {
    if (row.value == null) return { ...row, rank: '—', place: null };
    if (sorted[i - 1]?.value !== row.value) place = i + 1;
    const tied = sorted[i + 1]?.value === row.value || i + 1 !== place;
    return { ...row, rank: (tied ? 'T' : '') + place, place };
  });
}

function groupsFor(game, week, participants, cards, teams) {
  if (game.format === 'pick') {
    const picks = new Map();
    for (const p of participants) {
      const id = String(p.player_id), partner = cards.get(id)?.partner_id;
      const ids = partner == null ? [id] : [id, String(partner)].sort();
      picks.set(ids.join('|'), ids);
    }
    return [...picks.values()];
  }
  if (game.teamType) {
    const assignments = teams ?? getTeamsForWeek({ weekId: week.id, teeSheet: week.teeSheet, game });
    return assignments.filter(team => team.status !== 'incomplete').map(team => team.memberIds.map(String));
  }
  return participants.map(p => [String(p.player_id)]);
}

function countHole(format, i, values, gross) {
  const sorted = [...values].sort(ascending);
  switch (format) {
    case 'two-low': return sorted[0] + sorted[1];
    case 'one-two-three': return sum(sorted.slice(0, 1 + i % 3));
    case 'mixed-net':
      if (i % 3 === 1) return gross.every(n => n === gross[0]) ? gross[0] : null;
      return i % 3 === 0 ? sorted[0] : sorted.at(-1);
    case 'pick': return sum(values);
    default: return sorted[0];
  }
}

export function gameRows({ week, game, players, participants = [], cards = [], teams, closed }, summarize) {
  if (!supported(game, week) || game.format === 'events') return [];
  const holes = holesFor(week.nineHoles);
  const roster = participants.filter(p => same(p.week_id, week.id));
  const names = new Map(players.map(p => [String(p.id), p.name]));
  const byPlayer = new Map();
  for (const card of cards.filter(c => same(c.week_id, week.id))) {
    const saved = { ...card, summary: summarize(card) };
    for (const id of card.member_ids) byPlayer.set(String(id), saved);
  }
  const groups = groupsFor(game, week, roster, byPlayer, teams);
  return ranked(groups.map(assigned => {
    const submitted = assigned.filter(id => byPlayer.get(id)?.submitted_at);
    const ids = closed && game.allowThree && game.scoringMode === 'team' && submitted.length === 3 ? submitted : assigned;
    const members = ids.map(id => byPlayer.get(id));
    const groupCards = [...new Set(members.filter(Boolean))];
    const shared = game.scoringMode === 'scramble';
    const single = ids.length === 1 || shared;
    const card = single ? members[0] : null;
    const missingPick = game.format === 'pick' && ids.length === 1;
    const details = holes.map((hole, i) => {
      const balls = shared ? [card] : members;
      const gross = balls.map(c => c?.gross_scores[i]);
      const ready = !missingPick && gross.every(Number.isInteger);
      const net = ready ? gross.map((g, j) => g - balls[j].summary.strokes[i]) : [];
      const value = ready ? countHole(game.format, i, net, gross) : null;
      const count = game.format === 'one-two-three' ? 1 + i % 3 : ['two-low', 'pick'].includes(game.format) ? 2 : 1;
      return { number: hole.number, score: value, par: hole.par * count };
    });
    const played = details.filter(h => h.score != null);
    const thru = played.length;
    const finished = thru === 9 && members.every(c => c?.submitted_at);
    const throwOut = game.format === 'throw-three';
    if (throwOut) [...played].sort((a, b) => a.score - b.score).slice(6).forEach(h => { h.dropped = true; });
    const kept = played.filter(h => !h.dropped);
    const total = thru ? sum(kept.map(h => h.score)) : null;
    const toPar = thru ? total - sum(kept.map(h => h.par)) : null;
    // A partial six-hole sum must never beat a full score merely because
    // fewer holes have been entered. Show progress until six are available.
    const value = closed && !finished ? null : throwOut ? (thru >= 6 ? total : null) : toPar;
    const status = closed && !finished ? 'Did not finish' : missingPick ? 'Awaiting pick' : finished ? 'Submitted' : thru === 9 ? 'Awaiting submission'
      : !groupCards.length ? 'Not started' : !thru && !single ? 'Waiting for group' : 'In progress';
    return {
      key: ids.join('|'), playerId: ids[0], playerIds: ids, name: ids.map(id => names.get(id) || 'League player').join(' & '),
      team: ids.length > 1, card, groupCards, details, status, finished, thru, value, total, toPar,
      gross: card?.summary.gross ?? null, net: card?.summary.net ?? null,
      greenTotal: game.format === 'tees' && finished ? sum([2,5,8].map(i => details[i].score)) : null,
      worstTotal: isMixed(game) && finished ? sum([2,5,8].map(i => details[i].score)) : null,
    };
  }));
}

export function roundComplete(participants, cards) {
  const locked = new Set(cards.filter(c => c.submitted_at).flatMap(c => c.member_ids.map(String)));
  return participants.length > 0 && participants.every(p => locked.has(String(p.player_id)));
}
