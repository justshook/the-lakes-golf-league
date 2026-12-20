import { calc9HoleHandicap, calcTeamHandicap, courseHoles } from '../constants.js';
import { getTeamsForWeek } from './teams.js';

// These IDs are persisted. Names, dates and the order of the schedule are display data.
export const formats = [
  ['individual', 'Low Net / Low Gross', 'Lowest net wins. Low gross is shown separately.'],
  ['throw-three', 'Throw Out 3 Worst Holes', 'Add your six lowest net hole scores. Play and record all nine.'],
  ['player-b', 'Player B Special', 'Two mulligans. No mulligans for Greenies. Record your resulting gross scores. Lowest net wins.'],
  ['tees', 'Black, White & Green', 'Rotate black, white and green tees in order. Lowest net wins.'],
  ['three-club', '3 Club Challenge', 'Three clubs plus a putter. Lowest net wins.'],
  ['2-person', '2-person scramble', 'Play the best shot each time. One shared gross card and one team handicap.', '2-person', 'scramble'],
  ['4-person', '4-person scramble', 'Play the best shot each time. One shared gross card and one team handicap.', '4-person', 'scramble'],
  ['shamble', 'Best Ball Shamble', 'Use the best drive, then play your own ball. Use each player’s drive at least once. Count the lowest net each hole.', '4-person'],
  ['two-low', 'Low Net Team Tournament', 'Add the two lowest net scores on every hole.', '4-person'],
  ['one-two-three', '1-2-3 Best Ball', 'Count the lowest net score, then the lowest two, then the lowest three. Repeat three times.', '4-person'],
  ['two-ball', 'Two Ball Low Net', 'Play your own ball. Count the lower net score of the pair on each hole.', '2-person'],
  ['mixed-net', 'Best Ball / Scramble / Worst Ball', 'Rotate lowest net, shared scramble gross and highest net. Repeat three times.', '4-person'],
  ['pick', 'Pick a Player', 'Choose another scheduled player before you start. Combine both net scores. Mutual picks count once.'],
  ['fourball', 'Ryder Cup – Fourball', 'Lower net ball of each pair plays the other pair. Most holes wins one match point. Halved matches earn ½ each.', '2-person'],
  ['singles', 'Ryder Cup – Singles', 'Head-to-head net match play. Most holes wins one match point. Halved matches earn ½ each.'],
  ['championship', 'Championship', 'Low net by flight. Your first two posted championship rounds count toward the 18-hole title.'],
  ['events', 'Special Events Night', 'Hole contests are decided by the flags. There is no stroke-play winner.'],
].map(([format, gameName, gameDescription, teamType = null, scoringMode = teamType ? 'team' : 'individual']) => ({
  format, gameName, gameDescription, teamType, scoringMode, handicapFormat: scoringMode === 'scramble' ? 'scramble' : 'individual',
  sideGame: format === 'events' ? null : 'Greenies',
  allowThree: teamType === '4-person',
}));

export const isCup = game => ['fourball', 'singles'].includes(game?.format);
export const isMixed = game => game?.format === 'mixed-net';
export const holesFor = nine => nine === 'back' ? courseHoles.slice(9) : courseHoles.slice(0, 9);
export const cardHoles = game => holesFor(game.nineHoles).map((hole,i) =>
  isMixed(game) && i % 3 === 1 ? { ...hole, sharedGross: true } : hole);

export function gameRules(format, nineHoles = 'front') {
  const rule = formats.find(item => item.format === format);
  if (!rule || !['front', 'back'].includes(nineHoles)) throw new Error('Choose a supported game and nine.');
  return { ...rule, nineHoles };
}
export function supported(game, week) {
  if (!game || !['front', 'back'].includes(week.nineHoles)) return false;
  if (!game.format) return week.nineHoles === 'front' && (game.scoringMode === 'individual' && !game.teamType ||
    game.scoringMode === 'scramble' && ['2-person', '4-person'].includes(game.teamType));
  const rule = formats.find(item => item.format === game.format);
  return rule && rule.scoringMode === game.scoringMode && rule.teamType === game.teamType && game.nineHoles === week.nineHoles;
}

export function freezeParticipants({ weekId, teeSheet, game, players }) {
  const teams = getTeamsForWeek({ weekId, teeSheet, game });
  const handicap = id => {
    const player = players.find(p => String(p.id) === String(id));
    if (player?.handicap == null || !Number.isFinite(Number(player.handicap))) throw new Error('Record a handicap for every scheduled player before publishing.');
    return calc9HoleHandicap(player.handicap, game.nineHoles);
  };
  return teeSheet.flatMap(slot => slot.players.map(id => {
    const team = teams.find(t => t.memberIds.some(member => String(member) === String(id)));
    const shared = game.scoringMode === 'scramble';
    return {
      week_id: String(weekId), player_id: Number(id), tee_time: slot.time, team_id: team?.teamId || null,
      handicap_used: shared ? calcTeamHandicap(team.memberIds.map(handicap), 'scramble') : handicap(id),
    };
  }));
}

export function holeRule(game, i) {
  switch (game?.format) {
    case 'tees': return ['Black tees', 'White tees', 'Green tees'][i % 3];
    case 'one-two-three': return ['Lowest net counts', 'Two lowest nets count', 'Three lowest nets count'][i % 3];
    case 'mixed-net': return ['Best ball', 'Scramble · Enter the team gross score', 'Worst ball'][i % 3];
    default: return '';
  }
}
