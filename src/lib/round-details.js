import { supported } from './game-rules.js';

export function roundDetails(round) {
  const game = { ...round.rule_snapshot, weekId: round.week_id };
  const week = { id: round.week_id, seasonWeek: game.seasonWeek, label: game.seasonWeek ? '2027 · Week ' + game.seasonWeek : undefined, publishedAt: round.published_at, gameFormat: game.format, date: round.date, nineHoles: game.nineHoles || 'front', status: round.status, teeSheet: round.tee_sheet || [], attendanceDeadline: round.attendance_deadline, scoreSubmissionEnabled: round.score_submission_enabled, weatherCancelled: round.status === 'cancelled', legacy: false };
  week.isScoringSupported = supported(game, week);
  return { game, week };
}
