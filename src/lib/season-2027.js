import { gameRules } from './game-rules.js';

export function seasonGame(seasonWeek, format, nineHoles) {
  if (!seasonWeek) return gameRules(format, nineHoles);
  if (!Number.isInteger(seasonWeek) || seasonWeek < 1 || seasonWeek > 20) throw new Error('Choose a week from 1 to 20.');
  if (seasonWeek === 20) return {
    ...gameRules('events', nineHoles), seasonWeek,
    gameName: 'Special Events Night & Awards Dinner',
    gameDescription: 'Play a different flag contest on each hole. Join us after golf for dinner and the Championship and season awards.',
  };
  if (seasonWeek >= 17) return {
    ...gameRules('championship', nineHoles), seasonWeek,
    gameName: seasonWeek === 19 ? 'Championship · Round 3 (makeup)' : 'Championship · Round ' + (seasonWeek - 16),
    gameDescription: seasonWeek === 19
      ? 'Make up a missed nine. Your first two submissions count. Flight results close at 8 PM Central. Awards follow next week’s Special Events Night.'
      : 'Individual low net by flight. Your first two submitted nines count. Week 19 is the makeup round.',
  };
  if (format === 'championship') throw new Error('The Championship is scheduled for Weeks 17–19.');
  if (!format) return { seasonWeek, nineHoles, gameName: 'Game to be announced', gameDescription: 'The commissioner will choose the game before publishing the tee sheet.' };
  return { ...gameRules(format, nineHoles), seasonWeek };
}

// Week numbers are stable even when a date changes or play is cancelled.
// Use the actual 2026 games, including recorded overrides for Weeks 8 and 16.
const regularGames = [
  '2-person','throw-three','shamble','two-low','fourball','singles','events','individual',
  'individual','player-b','one-two-three','tees','pick','mixed-net','three-club','three-club',
];
export const schedule2027 = Array.from({length:20}, (_,i) => {
  const offset = i < 7 ? i : i + 1;
  const date = new Date(Date.UTC(2027,3,12 + 7*offset)).toISOString().slice(0,10);
  const nineHoles = offset % 2 ? 'back' : 'front';
  return { seasonWeek:i+1, date, nineHoles, game:seasonGame(i+1,regularGames[i],nineHoles) };
});
