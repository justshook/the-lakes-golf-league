import { calculateFlights, leagueFlights } from '../constants.js';
import { ranked } from './game-scoring.js';

export function earlierRounds(week, games, weeks, match) {
  return weeks.filter(w => w.date < week.date && w.date.slice(0,4) === week.date.slice(0,4)
    && !w.weatherCancelled && ['published', 'finalized'].includes(w.status))
    .sort((a,b) => a.date.localeCompare(b.date))
    .flatMap(w => {
      const game = games.find(g => String(g.weekId) === String(w.id));
      return match(game) ? [{ week: w, game }] : [];
    });
}

export function seasonMoney(players, weeks, year) {
  const ids = new Set(weeks.filter(w => w.date?.startsWith(year + '-')).map(w => String(w.id)));
  return players.map(p => {
    const cents = Object.entries(p.weeklyMoney || {}).filter(([id]) => ids.has(id))
      .flatMap(([, awards]) => Object.values(awards))
      .reduce((sum, amount) => sum + Math.round(Number(amount) * 100), 0);
    return { ...p, totalMoney: cents / 100 };
  }).sort((a,b) => b.totalMoney - a.totalMoney || a.name.localeCompare(b.name));
}

export function isChampionshipWeek(week) {
  return week?.date?.startsWith('2027-') && [17,18,19].includes(week.seasonWeek);
}

export function seedFlights(week, games, weeks, players, scores) {
  const numbered = isChampionshipWeek(week);
  // Republishing a draw, a cancellation or a later payment cannot reshuffle a locked field.
  const locked = weeks.filter(w => numbered ? isChampionshipWeek(w)
    : w.date <= week.date && w.date.slice(0,4) === week.date.slice(0,4))
    .sort((a,b) => a.date.localeCompare(b.date))
    .map(w => games.find(g => String(g.weekId) === String(w.id) && g.format === 'championship'))
    .find(g => Object.keys(g?.flights || {}).length);
  if (locked) return locked.flights;
  const eligible = new Set(earlierRounds(week, games, weeks, g => g?.format !== 'championship')
    .filter(({week:w}) => !numbered || (w.seasonWeek >= 1 && w.seasonWeek <= 16))
    .map(item => String(item.week.id)));
  const roster = players.map(p => ({
    ...p,
    weeklyMoney: Object.fromEntries(Object.entries(p.weeklyMoney || {}).filter(([id]) => eligible.has(id))
      .map(([id,awards]) => [id,{ cents: Object.values(awards).reduce((sum,v) => sum + Math.round(Number(v)*100),0) }])),
    weeksPlayed: scores.filter(s => eligible.has(String(s.week_id)) && String(s.player_id) === String(p.id)).length,
  }));
  const assignments = calculateFlights(roster, []);
  return Object.fromEntries(Object.entries(assignments).map(([id, entry]) => [id, entry.flight.id]));
}

export function championshipBoards(flights, players, previous, rows = [], currentWeek) {
  const boards = Object.keys(flights || {}).length ? leagueFlights : [];
  const roundsInOrder = previous.filter(({week}) => !week?.seasonWeek || isChampionshipWeek(week))
    .filter(({week}) => !week?.weatherCancelled && week?.status !== 'cancelled')
    .sort((a,b) => (a.week?.seasonWeek || 0) - (b.week?.seasonWeek || 0));
  return boards.map(flight => {
    const entries = players.filter(p => flights[p.id] === flight.id).map(p => {
      const id = String(p.id);
      const posted = roundsInOrder.flatMap(({week,scores},i) => {
        const score = scores.find(s => String(s.player_id) === id);
        return score?.net_score != null && Number.isFinite(Number(score.net_score))
          ? [{ label: week?.seasonWeek ? 'W' + week.seasonWeek : 'R' + (i+1), net: Number(score.net_score), ...(score.gross_score != null ? {gross:Number(score.gross_score)} : {}) }] : [];
      });
      const current = rows.find(row => String(row.playerId) === id);
      if (current?.finished && current.total != null) posted.push({
        label: currentWeek?.seasonWeek ? 'W' + currentWeek.seasonWeek : 'R' + (previous.length+1), net: current.total, gross: current.gross,
      });
      const rounds = posted.slice(0,2).map(r => r.net);
      const total = rounds.reduce((n,x) => n+x, 0);
      const counting = posted.slice(0,2);
      const gross = counting.length === 2 && counting.every(r => Number.isFinite(r.gross))
        ? counting[0].gross + counting[1].gross : null;
      return { name: p.name, key: id, gross, posted, rounds, total, thru: rounds.length * 9, value: rounds.length === 2 ? total : null };
    });
    const bestGross = Math.min(...entries.map(e=>e.gross ?? Infinity));
    return { ...flight, entries: ranked(entries), lowGross: entries.filter(e=>e.gross===bestGross) };
  });
}

// Pair adjacent units on the first date. Carry sides forward by player ID
// even if tee times change. Never silently switch an established side.
export function cupDraw(game, teeSheet, previous) {
  const sides = new Map();
  for (const {game: prior} of previous) {
    for (const match of prior.matches || []) match.forEach((ids, side) => ids.forEach(id => sides.set(String(id), side)));
  }
  const units = teeSheet.flatMap(slot => game.format === 'fourball'
    ? slot.teams.map(t => t.memberIds.map(String)) : slot.players.map(id => [String(id)]));
  if (units.length % 2) throw new Error('Ryder Cup needs an even number of opposing sides. Check the field before publishing.');
  const teams = [[], []], free = [];
  for (const ids of units) {
    const known = new Set(ids.map(id => sides.get(id)).filter(side => side != null));
    if (known.size > 1) throw new Error('Opponents from the prior round cannot play as a pair. Regenerate the draw.');
    if (!known.size) free.push(ids);
    else teams[[...known][0]].push(ids);
  }
  for (const ids of free) teams[teams[0].length <= teams[1].length ? 0 : 1].push(ids);
  if (teams[0].length !== teams[1].length) throw new Error('Ryder Cup sides are uneven. Pair equal numbers from each side.');
  return teams[0].map((left,i) => [left,teams[1][i]]);
}

export function cupResults(matches, rows) {
  const points = [0,0];
  const byUnit = new Map(rows.map(row => [[...row.playerIds].sort().join('|'), row]));
  const results = matches.map(match => {
    const [left, right] = match.map(ids => byUnit.get([...ids].sort().join('|')));
    let lead = 0, thru = 0;
    left?.details.forEach(({score},i) => {
      const other = right?.details[i].score;
      if (score == null || other == null) return;
      lead += Math.sign(other - score);
      thru++;
    });
    const finished = Boolean(left?.finished && right?.finished && thru === 9);
    if (finished) {
      points[0] += lead > 0 ? 1 : lead === 0 ? 0.5 : 0;
      points[1] += lead < 0 ? 1 : lead === 0 ? 0.5 : 0;
    }
    return {left, right, thru, lead, finished};
  });
  return {points, results};
}

// Swapping complete units keeps each golfer in exactly one match and preserves
// the published tee groups. A returning golfer must stay on the same side.
export function swapCupUnits(matches, from, to) {
  const units = matches.flat();
  [units[from],units[to]] = [units[to],units[from]];
  return matches.map((_,i) => units.slice(2*i,2*i+2));
}

export function validateCupDraw(game, teeSheet, previous) {
  const generated = cupDraw(game,teeSheet,previous);
  const expected = generated.flat().map(unit => [...unit].sort().join('|')).sort();
  const proposed = game.matches || generated;
  const actual = proposed.flat().map(unit => [...unit].sort().join('|')).sort();
  if (proposed.some(pair => pair.length !== 2) || JSON.stringify(expected) !== JSON.stringify(actual))
    throw new Error('Every Ryder Cup entry must play exactly one match.');
  const returning = new Map();
  previous.forEach(item => (item.game.matches || []).forEach(match => match.forEach((unit,side) => unit.forEach(id => returning.set(String(id),side)))));
  if (proposed.some(pair => pair.some((unit,side) => unit.some(id => returning.has(String(id)) && returning.get(String(id)) !== side))))
    throw new Error('A returning player must remain on the same Ryder Cup side.');
  return proposed;
}

// If Singles was played first, a normal draw can put opposing players
// together. Pair within a tee time first, then trade places between tee
// times only if availability and all the scheduling constraints still hold.
export function alignCupPairs(teeSheet, previous, valid, createTeam) {
  const sides = new Map();
  previous.forEach(item => (item.game.matches || []).forEach(match => match.forEach((unit,side) => unit.forEach(id => sides.set(String(id),side)))));
  if (!sides.size) return teeSheet;
  const pairs = teeSheet.flatMap((slot,s) => slot.teams.map(t => ({slot:s, ids:[...t.memberIds]})));
  const conflicts = pair => new Set(pair.ids.map(id=>sides.get(String(id))).filter(side=>side!=null)).size > 1;
  const rebuild = () => teeSheet.map((slot,s) => {
    const teams = pairs.filter(p=>p.slot===s).map(p=>createTeam(p.ids));
    return {...slot, teams, players:teams.flatMap(t=>t.memberIds)};
  });
  for (const pair of pairs) {
    if (!conflicts(pair)) continue;
    const alternatives = pairs.filter(p=>p!==pair).sort((a,b) => Number(a.slot!==pair.slot)-Number(b.slot!==pair.slot));
    search: for (const other of alternatives) {
      for (let i=0;i<pair.ids.length;i++) for (let j=0;j<other.ids.length;j++) {
        [pair.ids[i],other.ids[j]] = [other.ids[j],pair.ids[i]];
        if (!conflicts(pair) && !conflicts(other) && valid(rebuild())) break search;
        [pair.ids[i],other.ids[j]] = [other.ids[j],pair.ids[i]];
      }
    }
  }
  return rebuild();
}
