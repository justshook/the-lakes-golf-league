import React from 'react';
import { swapCupUnits } from '../lib/series';

export default function CupSetup({ matches, name, onChange }) {
  const units = matches.flat();
  const label = unit => unit.map(name).join(' & ');
  return <section className="space-y-3 rounded-xl border bg-white p-4 text-sm">
    <h3 className="font-semibold">Ryder Cup · Red vs. Blue</h3>
    {onChange && <p className="text-xs text-muted-foreground">Choose an entry to swap it with another. Returning players keep their side across rounds.</p>}
    {matches.map((pair,i) => <div key={i} className="grid gap-2 border-t pt-3 sm:grid-cols-2">
      {pair.map((unit,side) => {
        const position = i*2+side;
        const title = 'Match ' + (i+1) + ' · ' + (side ? 'Blue' : 'Red');
        return <label key={side} className="min-w-0">
          <span className="block text-xs font-semibold">{title}</span>
          {onChange ? <select className="mt-1 min-h-11 w-full rounded-md border bg-white px-2" value={position}
            onChange={e => onChange(swapCupUnits(matches,position,Number(e.target.value)))}>
            {units.map((u,j) => <option key={j} value={j}>{label(u)}</option>)}
          </select> : label(unit)}
        </label>;
      })}
    </div>)}
  </section>;
}
