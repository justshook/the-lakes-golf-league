import React from 'react';
import { formats, gameRules } from '../lib/game-rules';

export default function GameSelect({ id, game, onChange, disabled }) {
  const selectClass = 'mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm';
  const format = game.format || (game.scoringMode === 'scramble' ? game.teamType : 'individual');
  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
      <label className="min-w-0 text-sm font-medium" htmlFor={id}>Game
        <select className={selectClass} id={id} disabled={disabled} value={format}
          onChange={event => onChange(gameRules(event.target.value, game.nineHoles))}>
          {formats.map(rule => <option key={rule.format} value={rule.format}>{rule.gameName}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-medium">Course
        <select className={selectClass} disabled={disabled} value={game.nineHoles}
          onChange={event => onChange(gameRules(format, event.target.value))}>
          <option value="front">Front nine</option><option value="back">Back nine</option>
        </select>
      </label>
    </div>
    <p className="text-xs leading-5 text-muted-foreground">{game.gameDescription}</p>
  </div>;
}
