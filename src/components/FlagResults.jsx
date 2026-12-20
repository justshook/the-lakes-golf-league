import React, { useState } from 'react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { holesFor } from '../lib/game-rules';
import { supabase } from '../supabaseClient';

export function contests(game) {
  const holes = holesFor(game.nineHoles);
  const specials = ['Longest putt', 'Longest drive', 'Closest in two', 'Closest to the 100-yard marker', 'Closest from the fairway bunker', 'Closest with a 6 iron'];
  return holes.flatMap(hole => {
    if (game.format === 'events') return [{ ...hole, title: hole.par === 3 ? 'Greenie with birdie' : specials.shift() }];
    return hole.par === 3 ? [{ ...hole, title: 'Greenie' }] : [];
  });
}

export default function FlagResults({ week, game, winners, refresh }) {
  const { players } = useLeague();
  const { isAdmin, isDemo } = usePlayerSession();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const scheduled = new Set(week.teeSheet.flatMap(slot => slot.players.map(String)));
  const field = players.filter(p => scheduled.has(String(p.id))).sort((a,b) => a.name.localeCompare(b.name));
  async function save(hole, value) {
    if (!isAdmin || saving || value === '') return;
    const player = value === 'none' ? null : Number(value);
    setSaving(true); setError('');
    try {
      if (isDemo) sessionStorage.setItem('flags:' + week.id, JSON.stringify({ ...winners, [hole]: player }));
      else {
        const result = await supabase.rpc('set_league_flag', { p_week_id: String(week.id), p_hole: hole, p_player: player });
        if (result.error) throw result.error;
      }
      await refresh();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }
  return <section className="space-y-3 border-t p-4">
    <div className="flex items-center justify-between">
      <h3 className="font-semibold">{game.format === 'events' ? 'Hole contests' : 'Greenies'}</h3>
      {isAdmin && <button onClick={() => setEditing(!editing)} className="min-h-11 text-sm underline">{editing ? 'Done' : 'Record flags'}</button>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {contests(game).map(({number, title}) => {
      const id = winners[number];
      return <div key={number} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
        <span>{number} · {title}</span>
        {isAdmin && editing ? <select aria-label={'Hole ' + number + ' winner'} className="min-h-11 max-w-full rounded-md border bg-white px-2"
          disabled={saving} value={id === null ? 'none' : id ?? ''} onChange={e => save(number,e.target.value)}>
          <option disabled value="">Select winner</option><option value="none">No winner</option>
          {field.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select> : <strong>{id === null ? 'No winner' : field.find(p => String(p.id) === String(id))?.name || 'Awaiting flag'}</strong>}
      </div>;
    })}
  </section>;
}
