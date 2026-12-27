import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, LoaderCircle } from 'lucide-react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { teeTimes } from '../constants';
import PlayerAccountGate from '../components/PlayerAccountGate';
import AttendanceControl from '../components/AttendanceControl';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';

const sameId = (a, b) => String(a) === String(b);
function MyScheduleContent() {
  const { weeks = [], weeklyGames = [] } = useLeague();
  const { playerId, rounds = {}, attendance = {}, availability = [], saveAvailability } = usePlayerSession();
  const [editing, setEditing] = useState(false);
  const [selectedTimes, setSelectedTimes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const sortedWeeks = [...weeks].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = sortedWeeks.filter(week => week.date >= today);
  const availabilityLabel = availability.length === 0 ? 'No times selected' : availability.length === teeTimes.length ? 'Any league tee time' : `${availability.length} available tee times`;
  function openAvailability() { setSelectedTimes(teeTimes.filter(time => availability.includes(time))); setError(''); setEditing(true); }
  async function save() {
    if (selectedTimes.length < 5) return setError('Choose at least 5 tee times.');
    setSaving(true); setError(''); setSuccess('');
    try { await saveAvailability(selectedTimes); setEditing(false); setSuccess('Your available tee times are saved for future schedules.'); } catch (e) { setError(e.message || 'We couldn’t save your availability. Please try again.'); } finally { setSaving(false); }
  }
  function roundCard(week, index) {
    const date = new Date(`${week.date}T12:00:00`);
    const game = weeklyGames.find(item => sameId(item.weekId, week.id));
    const roundStatus = week.status || rounds[String(week.id)]?.status;
    const published = ['published', 'finalized'].includes(roundStatus);
    const slot = published ? week.teeSheet?.find(item => item.players?.some(id => sameId(id, playerId))) : null;
    const isOut = attendance[String(week.id)]?.status === 'out';
    const cancelled = week.weatherCancelled || roundStatus === 'cancelled';
    const skipped = isOut && !cancelled;
    const status = cancelled ? 'Cancelled' : skipped ? 'Not playing' : slot ? slot.time : published ? 'No assignment' : 'Tee time pending';
    return (
      <Card key={week.id} className={skipped ? 'content-card bg-neutral-100 text-neutral-600' : 'content-card'}>
        <CardContent className="flex items-start gap-3 p-4 sm:gap-4 sm:p-5">
          <time dateTime={week.date} className={`flex w-12 shrink-0 flex-col items-center rounded-xl py-2.5 ${skipped ? 'bg-neutral-200' : 'bg-cream-200 text-forest-950'}`}>
            <span className="text-[11px] font-semibold uppercase tracking-wider">{date.toLocaleDateString('en-US', { month: 'short' })}</span>
            <span className="mt-0.5 font-display text-2xl font-semibold leading-none">{date.getDate()}</span>
          </time>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-xl font-bold leading-6">{game?.gameName || 'League round'}</h2>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span role="status">
                  <Badge variant="secondary" className={skipped ? 'border-0 bg-neutral-200 text-neutral-800' : 'border-0'}>{status}</Badge>
                </span>
                {index === 0 && !cancelled && !skipped && (
                  <span className="text-xs text-charcoal-600">{week.nineHoles === 'back' ? 'Back nine' : 'Front nine'}</span>
                )}
              </div>
              {!cancelled && <AttendanceControl week={week} assigned={Boolean(slot)} compact />}
            </div>
            {published && !cancelled && (
              <Button asChild variant="link" className="-ml-2 mt-1 px-2 text-xs">
                <Link to={`/league?week=${encodeURIComponent(week.id)}`}>See the full tee sheet<ArrowRight className="size-3.5" /></Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }
  return <div className="mx-auto max-w-3xl space-y-5">
    <h1 className="page-heading">My schedule</h1>
    <div className="space-y-3">
      {upcoming.length ? upcoming.map(roundCard) : <EmptySchedule title="You’re all caught up." description="Your next season’s rounds will appear here when the schedule is ready." />}
    </div>
    <Card className="content-card">
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Your available times</h2>
            <p className="mt-1 text-sm text-forest-900">{availabilityLabel}</p>
          </div>
          <Button variant="outline" onClick={openAvailability} aria-label="Edit available tee times">Edit</Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {availability.map(time => <span key={time} className="rounded-md bg-cream-200 px-2 py-1 text-xs text-charcoal-600">{time}</span>)}
        </div>
        {success && <p role="status" className="mt-3 text-sm text-forest-900">{success}</p>}
      </CardContent>
    </Card>
    <Dialog open={editing} onOpenChange={next => { if (!saving) setEditing(next); }}><DialogContent><DialogHeader className="pr-7 text-left"><DialogTitle>Your available tee times</DialogTitle><DialogDescription className="pt-2 leading-6">Choose at least 5 times you can reliably make. This updates future schedules; it won’t move a published tee time.</DialogDescription></DialogHeader><div className="grid grid-cols-3 gap-2">{teeTimes.map(time => <label key={time} className={`flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium ${selectedTimes.includes(time) ? 'border-forest-900 bg-forest-900/5 text-forest-950' : 'border-border text-charcoal-600'}`}><input className="sr-only peer" type="checkbox" value={time} checked={selectedTimes.includes(time)} onChange={e => setSelectedTimes(current => e.target.checked ? teeTimes.filter(t => current.includes(t) || t === time) : current.filter(t => t !== time))} disabled={saving} /><span className="flex items-center gap-1.5 rounded-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-forest-900">{selectedTimes.includes(time) && <Check className="size-3" />}{time}</span></label>)}</div><p role="status" className="text-sm">{selectedTimes.length} selected · Minimum 5</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<DialogFooter className="gap-2"><Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving || selectedTimes.length < 5}>{saving ? <><LoaderCircle className="size-4 animate-spin" />Saving…</> : 'Save availability'}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
function EmptySchedule({ title, description }) { return <Card className="content-card"><CardContent className="flex flex-col items-center p-8 text-center"><CalendarDays className="mb-4 size-7 text-forest-900" strokeWidth={1.5} /><h2 className="text-base font-semibold">{title}</h2><p className="mt-2 max-w-xs text-sm leading-6 text-charcoal-600">{description}</p></CardContent></Card>; }
export default function MySchedulePage() { return <PlayerAccountGate><MyScheduleContent /></PlayerAccountGate>; }
