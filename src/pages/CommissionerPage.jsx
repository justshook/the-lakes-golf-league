import { roundPrizes } from '../lib/prizes';
import CupSetup from '../components/CupSetup';
import GameSelect from '../components/GameSelect';
import { gameRules } from '../lib/game-rules';
import RegistrationReview from '../components/RegistrationReview';
import RegistrationList from '../components/RegistrationList';
import CommissionerLedger from '../components/CommissionerLedger';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CalendarDays, CheckCircle2, CloudRain, Flag, LoaderCircle, Plus, RefreshCw, Send, Shuffle } from 'lucide-react';
import { useLeague } from '../LeagueContext';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { chicagoToday, scoreEntryStatus, pastCutoff } from '../lib/live-scoring';
import { useLiveWeek } from '../hooks/useLiveWeek';
import { getTeamsForSlot } from '../lib/teams';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '../components/ui/dialog';

const sameId = (a, b) => String(a) === String(b);
const centralClock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago', dateStyle: 'short', timeStyle: 'short' });
const centralDeadline = value => [5, 6].map(offset => new Date(Date.parse(value + 'Z') + offset * 3600000)).find(date => Number.isFinite(date.getTime()) && centralClock.format(date).replace(' ', 'T') === value);
const assignmentSignature = (sheet, id) => {
  const group = sheet.find(slot => slot.players?.some(player => sameId(id, player)));
  const team = group?.teams?.find(item => item.memberIds?.some(player => sameId(id, player)));
  return group ? [group.time, group.players.map(String).sort().join(','), (team?.memberIds || []).map(String).sort().join(',')].join('|') : '';
};
const reasonLabels = {
  no_available_tee_time: 'No tee time matches their availability.',
  capacity_or_group_constraint: 'No space fits the available times and grouping rules.',
  fixed_partner_constraint: 'The required partner is not available.',
};

function AccessCard({ title, children, signIn = false }) {
  return <Card className="mx-auto max-w-lg rounded-2xl shadow-none">
    <CardHeader><CardTitle className="font-serif text-3xl">{title}</CardTitle></CardHeader>
    <CardContent className="space-y-5 text-sm leading-relaxed text-muted-foreground">
      <p>{children}</p>
      <Button asChild><Link to={signIn ? '/login' : '/league'}>{signIn ? 'Sign in' : 'View the league'}</Link></Button>
    </CardContent>
  </Card>;
}

export default function CommissionerPage() {
  const { user, isAdmin, loading, configured, isDemo } = usePlayerSession();
  const {
    playersForRound, players = [], weeks = [], playerScores = [], selectedWeek, setSelectedWeek,
    getGameForWeek, isLoading, dataError, generateDraft, publishDraft, cancelRound, createRound, refreshData,
    formatDate, formatShortDate, attendanceRows = [],
  } = useLeague();
  const draftKey = 'lakes:commissioner-drafts:v1:' + (user?.id ?? '');
  const [drafts, setDrafts] = useState({});
  const [publishOpen, setPublishOpen] = useState(false);
  useEffect(() => {
    try { setDrafts(JSON.parse(sessionStorage.getItem(draftKey) || '{}') || {}); }
    catch { setDrafts({}); }
  }, [draftKey]);
  const saveDraft = value => {
    const next = { ...drafts };
    if (value) next[weekKey] = value;
    else delete next[weekKey];
    setDrafts(next);
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* Draft stays available until this page is closed. */ }
  };
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newRoundDate, setNewRoundDate] = useState('');
  const [newRoundDeadline, setNewRoundDeadline] = useState('');
  const [newGame, setNewGame] = useState(() => gameRules('individual'));
  const [choice, setChoice] = useState(null);
  const week = weeks.find(row => sameId(row.id, selectedWeek)) || weeks[0];
  const weekKey = week ? String(week.id) : '';
  const draft = drafts[weekKey];
  const scoringOpen = scoreEntryStatus(week) === 'live';
  const late = !week?.legacy && week?.status === 'published' && pastCutoff(week);
  const live = useLiveWeek(isAdmin && (scoringOpen || late) ? week?.id : null);
  const changedAssignments = draft && week?.status === 'published'
    ? players.filter(player => assignmentSignature(week.teeSheet || [], player.id) !== assignmentSignature(draft.teeSheet, player.id))
    : [];
  const publishedGame = week ? getGameForWeek?.(week.id) || {} : {};
  const game = draft?.game || publishedGame;
  const selectedGame = choice || game;
  const teeSheet = draft?.teeSheet || week?.teeSheet || [];
  const playerMap = useMemo(() => new Map(players.map(player => [String(player.id), player])), [players]);
  const playerName = id => playerMap.get(String(id))?.name || 'Unknown player';
  const assignedIds = [...new Set(teeSheet.flatMap(slot => slot.players || []).map(String))];
  const roundScores = playerScores.filter(score => sameId(score.week_id ?? score.weekId, week?.id));
  const scoredIds = new Set(roundScores.map(score => String(score.player_id ?? score.playerId)));
  const roster = playersForRound?.(week) || players;
  const attendanceForRound = attendanceRows.filter(row => roster.some(p => sameId(p.id,row.player_id ?? row.playerId)) && sameId(row.week_id ?? row.weekId, week?.id));
  const responded = new Set(attendanceForRound.map(row => String(row.player_id ?? row.playerId)));
  const playingIds = attendanceForRound.filter(row => row.status === 'in').map(row => String(row.player_id ?? row.playerId));
  const waitingIds = roster.filter(player => !responded.has(String(player.id)) && player.type === 'full-time').map(player => String(player.id));
  const activeIds = new Set(live.cards.filter(card => !card.submitted_at).flatMap(card => card.member_ids.map(String)));
  const waitingForScore = assignedIds.filter(id => !scoredIds.has(id) && !activeIds.has(id));
  const absentIds = [...new Set(attendanceRows
    .filter(row => sameId(row.week_id ?? row.weekId, week?.id) && row.status === 'out')
    .map(row => String(row.player_id ?? row.playerId)))];
  const cancelled = week?.weatherCancelled || week?.status === 'cancelled';
  const finalized = week?.status === 'finalized' || week?.status === 'completed';
  const readOnly = Boolean(week?.legacy || finalized || cancelled);
  const status = cancelled ? 'Cancelled' : finalized ? 'Finalized' : week?.legacy ? 'Archived' : week?.status === 'published' ? 'Published' : 'Draft';
  const incompleteTeams = draft?.teeSheet?.flatMap(slot => getTeamsForSlot({ weekId: week?.id, slot, game }))
    .filter(team => team.status === 'incomplete') || [];
  const hasUnresolvedDraft = Boolean(draft?.unscheduled?.length || incompleteTeams.length);
  const controlsDisabled = Boolean(busy || isLoading || dataError || readOnly || late || roundScores.length || live.cards.length);
  const shortDate = date => formatShortDate?.(date) || date;

  useEffect(() => {
    setError('');
    setNotice('');
    setChoice(null);
    setCancelOpen(false);
    setPublishOpen(false);
  }, [weekKey]);

  function handleGenerate() {
    setError('');
    setNotice('');
    try {
      const result = generateDraft(week.id, { ...selectedGame });
      if (!result || !Array.isArray(result.teeSheet)) throw new Error('The tee sheet could not be generated. Please try again.');
      saveDraft(result);
      setChoice(null);
      setNotice('Draft generated. Review the groups below before publishing.');
    } catch (err) {
      setError(err?.message || 'The tee sheet could not be generated. Please try again.');
    }
  }

  async function handlePublish() {
    if (!draft || controlsDisabled || hasUnresolvedDraft) return;
    setBusy('publish');
    setError('');
    setNotice('');
    try {
      await publishDraft(week.id, draft);
      saveDraft(null);
      setPublishOpen(false);
      setNotice(isDemo ? 'Sample tee sheet published in this preview.' : 'Tee sheet published. Players can see their assignments in My Week.');
    } catch (err) {
      setError(err?.message || 'Publishing failed. Your draft is still here; please try again.');
    } finally {
      setBusy('');
    }
  }

  async function handleCancel() {
    setBusy('cancel');
    setError('');
    setNotice('');
    try {
      await cancelRound(week.id);
      saveDraft(null);
      setCancelOpen(false);
      setNotice(isDemo ? 'Sample round cancelled in this preview.' : 'Round cancelled. Players will see the cancellation in their schedule.');
    } catch (err) {
      setError(err?.message || 'The round could not be cancelled. Please try again.');
    } finally {
      setBusy('');
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    const deadline = centralDeadline(newRoundDeadline);
    if (!newRoundDate || !deadline) {
      setError('Choose a round date and a valid attendance deadline.');
      return;
    }
    if (newRoundDeadline >= `${newRoundDate}T23:59:59`) {
      setError('The attendance deadline must be before the end of the round date.');
      return;
    }
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const created = await createRound({ date: newRoundDate, attendanceDeadline: deadline.toISOString(), format: newGame.format, nineHoles: newGame.nineHoles });
      if (created?.id != null) setSelectedWeek(created.id);
      setCreateOpen(false);
      setNewRoundDate('');
      setNewRoundDeadline('');
      setNotice(isDemo ? 'Sample round added in this preview.' : 'Round added. Players can now update their attendance.');
    } catch (err) {
      setError(err?.message || 'The round could not be added. Please try again.');
    } finally {
      setBusy('');
    }
  }

  if (loading || isLoading) return <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted-foreground"><LoaderCircle className="size-5 animate-spin" />Loading commissioner tools…</div>;
  if (!configured && !isDemo) return <AccessCard title="League setup needed">The league connection must be configured before commissioner tools are available.</AccessCard>;
  if (!user) return <AccessCard title="Your league, in order." signIn>Sign in with your commissioner account to manage attendance and publish the week’s tee sheet.</AccessCard>;
  if (!isAdmin) return <AccessCard title="Commissioner access">This page is available to league commissioners. Your personal schedule, results, and winnings are in My Week.</AccessCard>;

  return <div className="mx-auto max-w-4xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-serif text-4xl text-forest-950 sm:text-5xl">Commissioner desk</h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Check who’s playing, build balanced groups, and publish the week.</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={Boolean(busy || isLoading)} onClick={async () => { setNotice(''); setError(''); await refreshData?.(); }}><RefreshCw aria-hidden="true" />Refresh</Button><Button asChild variant="outline" size="sm"><Link to="/league">League view<ArrowUpRight aria-hidden="true" /></Link></Button>{createRound && <Button size="sm" disabled={Boolean(busy || dataError)} onClick={() => { setError(''); setCreateOpen(true); }}><Plus aria-hidden="true" />Add round</Button>}</div>
    </header>

    {dataError && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>League data needs attention</AlertTitle><AlertDescription>{typeof dataError === 'string' ? dataError : dataError.message || 'The latest league data could not be loaded. Reload before making changes.'}</AlertDescription></Alert>}
    {error && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>Action could not be completed</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <div role="status" className="flex items-start gap-3 rounded-xl border border-forest-900/15 bg-forest-900/5 px-4 py-3 text-sm text-forest-950"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><p>{notice}</p></div>}

    <Dialog open={createOpen} onOpenChange={open => { if (!busy) setCreateOpen(open); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a league round</DialogTitle><DialogDescription className="pt-2 leading-relaxed">Create the date and game, then generate its tee sheet when attendance is ready.</DialogDescription></DialogHeader>
        <form onSubmit={handleCreate} className="space-y-4">
          <div><label htmlFor="new-round-date" className="mb-2 block text-sm font-medium">Round date</label><Input id="new-round-date" type="date" required value={newRoundDate} onChange={event => { setNewRoundDate(event.target.value); setNewRoundDeadline(event.target.value ? event.target.value + 'T12:00' : ''); }} disabled={Boolean(busy)} className="min-h-11" /></div>
          <div><label htmlFor="new-round-deadline" className="mb-2 block text-sm font-medium">Attendance deadline</label><Input id="new-round-deadline" type="datetime-local" required value={newRoundDeadline} onChange={event => setNewRoundDeadline(event.target.value)} disabled={Boolean(busy)} aria-describedby="deadline-timezone" className="min-h-11" /><p id="deadline-timezone" className="mt-2 text-xs text-muted-foreground">Central time. The suggested noon cutoff leaves time to confirm groups before the first tee time.</p></div>
          <GameSelect id="new-round-game" game={newGame} onChange={setNewGame} disabled={Boolean(busy)} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2"><DialogClose asChild><Button type="button" variant="outline" disabled={Boolean(busy)}>Go back</Button></DialogClose><Button type="submit" disabled={Boolean(busy)}>{busy === 'create' && <LoaderCircle className="animate-spin" aria-hidden="true" />}{busy === 'create' ? 'Adding…' : 'Add round'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    {!week ? <Card className="rounded-2xl shadow-none"><CardContent className="space-y-3 p-6"><CalendarDays className="size-7 text-muted-foreground" /><h2 className="font-serif text-2xl">No rounds yet</h2><p className="text-sm text-muted-foreground">Add the next season’s rounds during league setup to start building tee sheets.</p></CardContent></Card> : <>
      <section aria-labelledby="round-heading" className="rounded-2xl bg-forest-950 p-5 text-cream-100 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs font-medium uppercase tracking-[0.18em] text-cream-200/65">{week.label || 'The round'}</p><h2 id="round-heading" className="mt-2 font-serif text-3xl">{shortDate(week.date)}</h2><p className="mt-2 text-sm text-cream-200/80">{publishedGame.gameName || publishedGame.name || 'League round'} · {week.nineHoles === 'back' ? 'Back nine' : 'Front nine'}</p></div>
          <Badge variant="outline" className="rounded-full border-cream-200/25 px-3 py-1 text-cream-100">{status}</Badge>
        </div>
        <div className="mt-5 border-t border-white/15 pt-4"><label htmlFor="commissioner-round" className="mb-2 block text-xs font-medium text-cream-200/80">Choose a round</label><select id="commissioner-round" className="min-h-11 w-full rounded-lg border border-white/25 bg-forest-900 px-3 py-2 text-sm text-cream-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400" value={weekKey} disabled={Boolean(busy)} onChange={event => {
          const next = weeks.find(row => sameId(row.id, event.target.value));
          if (next) setSelectedWeek(next.id);
        }}>{weeks.map(row => <option key={row.id} value={String(row.id)}>{row.seasonWeek ? 'Week ' + row.seasonWeek + ' · ' : ''}{formatDate?.(row.date) || row.date}{row.legacy ? ' · Archive' : row.status === 'cancelled' || row.weatherCancelled ? ' · Cancelled' : ''}</option>)}</select></div>
      </section>

      <nav aria-label="Commissioner sections" className="flex flex-wrap gap-x-5 text-sm"><a className="underline" href="#tee-sheet-heading">Tee sheet</a><a className="underline" href="#round-attendance">Attendance and scores</a><a className="underline" href="#commissioner-ledger-heading">Accounting</a></nav>
      <dl className="grid grid-cols-3 gap-2 sm:gap-4">
        {[['Scheduled', assignedIds.length], ['Sitting out', absentIds.length], ['Scores submitted', scoredIds.size]].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border bg-card p-3 sm:p-5"><dt className="text-xs font-medium text-muted-foreground sm:text-xs">{label}</dt><dd className="mt-2 font-serif text-3xl text-forest-950 sm:text-4xl">{value}</dd></div>)}
      </dl>

      {readOnly ? <div className="rounded-xl border bg-cream-200/60 px-4 py-4 text-sm leading-relaxed text-muted-foreground">{cancelled ? 'This round is cancelled. Its tee sheet is shown for reference.' : finalized ? 'This round is finalized. Assignments are locked to preserve the results.' : 'This archived round is read-only. Its existing schedule and results are preserved.'}</div> : <Card className="rounded-2xl shadow-none">
        <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3"><CardTitle className="flex items-center gap-2 text-base"><Shuffle className="size-4" aria-hidden="true" />Build the tee sheet</CardTitle></CardHeader>
        <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
          <GameSelect id="draft-game" game={selectedGame} disabled={controlsDisabled} onChange={next => { setChoice(next); saveDraft(null); setNotice('Generate and publish a new tee sheet to apply these rules.'); }} />
          {week.seasonWeek && <p className="text-sm font-medium">{roundPrizes(selectedGame)}</p>}
          {selectedGame.format === 'championship' && <p className="text-xs leading-5">Flights freeze when you publish the first Championship tee sheet. Record winnings for Weeks 1–16 of 2027 first.</p>}
          <p className="text-sm leading-relaxed text-muted-foreground">Use player availability and attendance to mix groups and reduce repeat partners. Review the draft, then make it visible to players.</p>
          {(roundScores.length > 0 || live.cards.length > 0) && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Scoring has started. Scheduling is locked so cards stay attached to the correct players.</p>}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button variant={draft ? 'outline' : 'default'} className="w-full sm:w-auto" onClick={handleGenerate} disabled={controlsDisabled || !players.length}><Shuffle aria-hidden="true" />{draft ? 'Regenerate draft' : 'Generate draft'}</Button>

          </div>
          {draft && <p className="text-xs leading-relaxed text-muted-foreground">{hasUnresolvedDraft ? 'Resolve unscheduled players and incomplete teams before publishing. Check the roster’s availability and the number of players, then regenerate.' : 'This draft is only visible here until you publish it.'}</p>}
        </CardContent>
      </Card>}

      {draft?.unscheduled?.length > 0 && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>{draft.unscheduled.length} player{draft.unscheduled.length === 1 ? '' : 's'} need attention</AlertTitle><AlertDescription><ul className="mt-3 space-y-2">{draft.unscheduled.map(row => <li key={row.playerId}><span className="font-semibold">{row.name || playerName(row.playerId)}:</span> {reasonLabels[row.reason] || row.reason?.replaceAll('_', ' ') || 'No eligible assignment was found.'}<p className="mt-1">Available tee times · {playerMap.get(String(row.playerId))?.availability?.join(', ') || 'None recorded'}</p></li>)}</ul></AlertDescription></Alert>}
      {hasUnresolvedDraft && <p className="text-sm">Ask affected players to update their <Link to="/schedule" className="underline">tee-time availability</Link>, then regenerate the draft. Check the <a href="#round-attendance" className="underline">attendance list</a> for absences before publishing.</p>}
      {draft?.warnings?.length > 0 && <Alert className="border-amber-200 bg-amber-50 text-amber-950"><AlertCircle className="size-4" /><AlertTitle>Review before publishing</AlertTitle><AlertDescription><ul className="mt-2 list-disc space-y-2 pl-4">{draft.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></AlertDescription></Alert>}

      {game.matches && <CupSetup matches={game.matches} name={playerName}
        onChange={draft && !controlsDisabled ? matches => saveDraft({ ...draft, game: { ...game, matches } }) : null} />}
      <section aria-labelledby="tee-sheet-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 id="tee-sheet-heading" className="font-serif text-2xl text-forest-950">{draft ? 'Draft tee sheet' : 'Tee sheet'}</h2><span className="text-xs text-muted-foreground">{teeSheet.filter(slot => slot.players?.length).length} groups</span></div>
        {!assignedIds.length ? <div className="rounded-xl border border-dashed p-7 text-center"><Flag className="mx-auto mb-3 size-6 text-muted-foreground" /><p className="text-sm text-muted-foreground">{cancelled ? 'No assignments for this cancelled round.' : 'Your tee sheet will appear here.'}</p></div> : <div className="grid gap-3 sm:grid-cols-2">{teeSheet.filter(slot => slot.players?.length).map((slot, slotIndex) => {
          const teams = getTeamsForSlot({ weekId: week.id, slot, game });
          const groups = teams.length ? teams : [{ teamId: `group-${slotIndex}`, memberIds: slot.players }];
          return <Card key={`${slot.time}-${slotIndex}`} className="overflow-hidden rounded-xl shadow-none"><CardHeader className="flex flex-row items-center justify-between space-y-0 border-b bg-cream-200/35 px-4 py-3"><CardTitle className="text-sm">{slot.time}</CardTitle><span className="text-xs text-muted-foreground">{slot.players.length} players</span></CardHeader><CardContent className="space-y-3 p-4">{groups.map((team, teamIndex) => <div key={team.teamId} className={teams.length ? 'rounded-lg bg-cream-200/45 p-3' : ''}>{teams.length > 0 && <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Team {teamIndex + 1}</p>{team.status === 'incomplete' && <Badge variant="outline" className="border-amber-300 text-xs text-amber-800">Needs partner</Badge>}</div>}<ul className="space-y-1">{team.memberIds.map(id => <li key={id} className="text-sm"><Link to={`/players/${id}`} className="block min-h-11 rounded-md py-3 font-medium text-forest-950 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{playerName(id)}</Link></li>)}</ul></div>)}</CardContent></Card>;
        })}</div>}
      </section>

      {draft && !readOnly && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <p className="text-sm">{hasUnresolvedDraft ? 'Resolve the assignments above before publishing.' : `${game.gameName} · ${game.nineHoles} nine`}</p>
        <Button onClick={week.status === 'published' ? () => setPublishOpen(true) : handlePublish} disabled={controlsDisabled || hasUnresolvedDraft || !assignedIds.length}><Send aria-hidden="true" />{busy === 'publish' ? 'Publishing…' : week.status === 'published' ? 'Review changes' : 'Publish tee sheet'}</Button>
      </div>}
      <Dialog open={publishOpen} onOpenChange={open => { if (!busy) setPublishOpen(open); }}>
        <DialogContent><DialogHeader><DialogTitle>Publish an updated tee sheet?</DialogTitle><DialogDescription>Publishing replaces the current assignments for this round.</DialogDescription></DialogHeader>
          <div className="max-h-[40vh] overflow-auto text-sm">{changedAssignments.length ? <ul className="space-y-2">{changedAssignments.map(player => <li key={player.id}><strong>{player.name}</strong><p>{(week.teeSheet || []).find(slot => slot.players.some(id => sameId(id, player.id)))?.time || 'Unassigned'} → {teeSheet.find(slot => slot.players.some(id => sameId(id, player.id)))?.time || 'Unassigned'} · group or tee time changed</p></li>)}</ul> : <p>No group or tee time changes.</p>}</div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter><Button variant="outline" onClick={() => setPublishOpen(false)} disabled={Boolean(busy)}>Keep reviewing</Button><Button onClick={handlePublish} disabled={controlsDisabled}>Publish tee sheet</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <section id="round-attendance" className="space-y-3">
        <h2 className="font-serif text-2xl">Attendance and scores</h2>
        {week.attendanceDeadline && <p className="text-sm">Attendance cutoff · {new Date(week.attendanceDeadline).toLocaleString('en-US', { timeZone: 'America/Chicago', timeZoneName: 'short' })}</p>}
        <Card className="rounded-xl shadow-none"><CardContent className="divide-y px-5 py-1">
          {late && <div className="space-y-2 py-4 text-sm"><strong>Late entry · Commissioner only</strong>
            <p>Player scoring closed at 8 PM Central. Enter any missing cards below.</p>
            {assignedIds.filter(id => !live.scores.some(s => sameId(s.player_id,id))).map(id => <Link className="block py-2 underline" key={id} to={`/round/${week.id}?player=${id}`}>Enter for {playerName(id)}</Link>)}
          </div>}
          {game.format && !cancelled && week.status !== 'draft' && <Link className="block py-4 text-sm underline" to={`/results?week=${week.id}`}>Results and flags</Link>}
          {[['Confirmed available', playingIds], ['Sitting out', absentIds], ['No response recorded', waitingIds], ...(scoringOpen ? [['In progress', [...activeIds]], ['Submitted', [...scoredIds]], ['Not started', waitingForScore]] : scoredIds.size ? [['Submitted', [...scoredIds]]] : [])].map(([label, ids]) => <details key={label} className="py-3"><summary className="min-h-11 cursor-pointer content-center text-sm font-medium">{label} · {ids.length}</summary><ul className="space-y-2 pb-3 pt-2 text-sm">{ids.map(id => <li key={id}>{playerName(id)}</li>)}</ul></details>)}
          {!scoringOpen && week.status === 'published' && week.date > chicagoToday() && <p className="py-3 text-sm">Scoring opens {shortDate(week.date)}.</p>}
        </CardContent></Card>
        {cancelled && <p className="text-sm">Players can see the cancellation. Share the <Link className="underline" to={`/league?week=${encodeURIComponent(week.id)}`}>cancelled round link</Link> and follow up on any payments separately.</p>}
      </section>

      {!readOnly && cancelRound && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5"><p className="text-xs text-muted-foreground">Weather or course closure?</p><Button variant="ghost" className="text-muted-foreground" disabled={controlsDisabled} onClick={() => setCancelOpen(true)}><CloudRain aria-hidden="true" />Cancel this round</Button></div>}
      <Dialog open={cancelOpen} onOpenChange={open => { if (!busy) setCancelOpen(open); }}>
        <DialogContent><DialogHeader><DialogTitle>Cancel the {shortDate(week.date)} round?</DialogTitle><DialogDescription className="pt-2 leading-relaxed">Players will see this round marked cancelled. This action does not issue refunds or send messages.</DialogDescription></DialogHeader>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<DialogFooter className="gap-2"><DialogClose asChild><Button variant="outline" disabled={Boolean(busy)}>Keep round</Button></DialogClose><Button variant="destructive" disabled={Boolean(busy)} onClick={handleCancel}>{busy === 'cancel' && <LoaderCircle className="animate-spin" aria-hidden="true" />}{busy === 'cancel' ? 'Cancelling…' : 'Cancel round'}</Button></DialogFooter></DialogContent>
      </Dialog>
    </>}
    {!isDemo && <RegistrationReview onDecision={() => refreshData({ background: true })} />}
    {!isDemo && <RegistrationList key={user.id} />}
    <CommissionerLedger />
  </div>;
}
