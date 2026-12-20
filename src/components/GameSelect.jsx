import React from 'react';
import { seasonGame } from '../lib/season-2027';
import { formats } from '../lib/game-rules';

export default function GameSelect({ id, game, onChange, disabled }) {
  const selectClass = 'mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm';
  const { seasonWeek } = game;
  const fixed = seasonWeek >= 17;
  const format = seasonWeek ? game.format || '' : game.format || (game.scoringMode === 'scramble' ? game.teamType : 'individual');
  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
      <label className="min-w-0 text-sm font-medium" htmlFor={id}>Game
        <select className={selectClass} id={id} disabled={disabled || fixed} value={format}
          onChange={event => onChange(seasonGame(seasonWeek, event.target.value, game.nineHoles))}>
          {!format && <option value="" disabled>Choose a game</option>}
          {fixed ? <option value={format}>{game.gameName}</option> : formats.filter(rule => !seasonWeek || rule.format !== 'championship').map(rule => <option key={rule.format} value={rule.format}>{rule.gameName}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-medium">Course
        <select className={selectClass} disabled={disabled} value={game.nineHoles}
          onChange={event => onChange(seasonGame(seasonWeek, format, event.target.value))}>
          <option value="front">Front nine</option><option value="back">Back nine</option>
        </select>
      </label>
    </div>
    <p className="text-xs leading-5 text-muted-foreground">{game.gameDescription}</p>
  </div>;
}
