import { holeRule } from '../lib/game-rules';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Minus, Plus } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { summarizeCard, formatToPar, maxHoleScore } from '../lib/live-scoring';

export function ScorecardTable({ card, onEdit }) {
  const summary = summarizeCard(card);
  return <div className="overflow-x-auto rounded-xl border"><table className="w-full text-left text-sm tabular-nums"><caption className="sr-only">Hole-by-hole scorecard</caption><thead className="bg-cream-200 text-xs"><tr>{['Hole', 'Par', 'Strokes', 'Gross', 'Net', ...(onEdit ? [''] : [])].map((label, i) => <th key={i} className="px-2 sm:px-3 py-3" scope="col">{label}</th>)}</tr></thead><tbody>{card.holes.map((hole, i) => <tr key={hole.number} className="border-t"><th className="px-2 sm:px-3 py-2" scope="row">{hole.number}</th><td className="px-2 sm:px-3 py-2">{hole.par}</td><td className="px-2 sm:px-3 py-2 text-forest-800">{summary.strokes[i] > 0 ? `+${summary.strokes[i]}` : summary.strokes[i]}</td><td className="px-2 sm:px-3 py-2 font-semibold">{card.gross_scores[i] ?? '—'}</td><td className="px-2 sm:px-3 py-2">{card.gross_scores[i] == null ? '—' : card.gross_scores[i] - summary.strokes[i]}</td>{onEdit && <td className="p-1"><Button variant="ghost" className="px-2 text-xs" aria-label={`Edit hole ${hole.number}`} onClick={() => onEdit(i)}>Edit</Button></td>}</tr>)}</tbody><tfoot className="border-t bg-cream-200 font-semibold"><tr><th className="px-2 sm:px-3 py-3" scope="row">Total</th><td className="px-2 sm:px-3 py-3">{card.holes.reduce((sum, hole) => sum + hole.par, 0)}</td><td className="px-2 sm:px-3 py-3">{summary.strokes.reduce((sum,n) => sum+n, 0)}</td><td className="px-2 sm:px-3 py-3">{summary.gross ?? '—'}</td><td className="px-2 sm:px-3 py-3">{summary.net ?? '—'}</td>{onEdit && <td />}</tr></tfoot></table></div>;
}

export default function LiveScorecard({ game, card, mutate, refresh, resultsUrl, editable = true, teammateNames = [] }) {
  const draftKey = `lakes:score-draft:v1:${card.week_id}:${card.entry_key}`;
  const clearDraft = () => { try { sessionStorage.removeItem(draftKey); } catch { /* Storage may be unavailable. */ } };
  const [recovered] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey));
      return !card.submitted_at && saved && Number.isInteger(saved.index) && saved.index >= 0 && saved.index < 9 && Number.isInteger(saved.revision) ? saved : null;
    } catch { return null; }
  });
  const [index, setIndex] = useState(() => recovered?.index ?? Math.max(0, card.gross_scores.findIndex(score => score == null)));
  const [draft, setDraft] = useState(recovered?.value ?? null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const draftRevision = useRef(recovered?.revision ?? null);
  const updateDraft = value => {
    draftRevision.current ??= card.revision;
    setDraft(value);
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ index, value, revision: draftRevision.current }));
    } catch { /* A local edit can still be saved while this card is open. */ }
  };
  function discardDraft() {
    setDraft(null);
    setAcceptedRevision(null);
    draftRevision.current = null;
    clearDraft();
    setError('');
  }
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [acceptedRevision, setAcceptedRevision] = useState(null);
  const [editingReview, setEditingReview] = useState(false);
  const [showEdits, setShowEdits] = useState(false);
  const nextFocus = useRef(null);
  const heading = useRef(null);
  const [reviewRevision, setReviewRevision] = useState(null);
  const summary = summarizeCard(card), hole = card.holes[index];
  const value = draft ?? card.gross_scores[index] ?? '';
  const max = maxHoleScore(hole);
  const invalidHoles = card.holes.filter((item, i) => card.gross_scores[i] != null && card.gross_scores[i] > maxHoleScore(item));
  const dirty = draft != null && draft !== card.gross_scores[index];
  const conflict = dirty && draftRevision.current != null && draftRevision.current !== card.revision && acceptedRevision !== card.revision;
  const reviewing = reviewRevision != null;
  const locked = Boolean(card.submitted_at);
  const readOnly = locked || !editable;
  const valid = value !== '' && Number.isInteger(Number(value)) && value >= 1 && value <= max;
  const willReview = editingReview || card.gross_scores.every((score, i) => score != null || i === index);
  useEffect(() => {
    if (!nextFocus.current) return;
    nextFocus.current = null;
    heading.current?.focus();
  }, [index, reviewing, readOnly]);
  useEffect(() => {
    if (readOnly || (!dirty && !pending)) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    function warnBeforeNavigation(event) {
      const link = event.target.closest?.('a[href]');
      if (!link || link.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!window.confirm(pending ? 'A score is saving. Leave this page?' : 'This score has not been saved to the card. Leave this page?')) {
        event.preventDefault();
      }
    }
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', warnBeforeNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', warnBeforeNavigation, true);
    };
  }, [dirty, pending, readOnly]);
  async function act(action) {
    if (pendingRef.current || readOnly || action === 'save' && (!valid || conflict)) return;
    pendingRef.current = true; setPending(true); setError('');
    try {
      const saved = await mutate({ action, hole: index + 1, gross: Number(value), revision: action === 'submit' ? reviewRevision : draftRevision.current ?? card.revision });
      discardDraft();
      nextFocus.current = true;
      if (action === 'submit') {
        setAnnouncement('Score submitted.');
      } else {
        setAnnouncement(`Hole ${hole.number} saved.`);
        const missing = saved.gross_scores.findIndex((score, i) => i > index && score == null);
        const firstMissing = saved.gross_scores.findIndex(score => score == null);
        if (firstMissing === -1) setReviewRevision(saved.revision);
        else setIndex(missing === -1 ? firstMissing : missing);
        setEditingReview(false);
      }
    } catch (e) { setError(e.message); }
    finally { pendingRef.current = false; setPending(false); }
  }
  function choose(next) {
    if (dirty || pending || (next === index && !reviewing)) return;
    nextFocus.current = true;
    setEditingReview(reviewing);
    setIndex(next);
    discardDraft();
    setReviewRevision(null);
  }

  const missingHoles = card.holes.filter((_, i) => card.gross_scores[i] == null);
  const strokes = summary.strokes[index];
  const stepLabel = editingReview ? 'Save & return to review' : willReview ? 'Save hole & review' : 'Save & next hole';

  return <div className="space-y-4">
    <p role="status" className="sr-only">{announcement}</p>
    <div className="rounded-xl bg-forest-950 px-3 py-2.5 text-cream-100 sm:p-4">
      <dl className="grid grid-cols-3 gap-2">{[
        ['Net to par', formatToPar(summary.toPar)],
        ['Gross', summary.gross ?? '—'],
        ['Holes', `${summary.thru} / 9`],
      ].map(([label, number]) => <div key={label}>
        <dt className="text-xs text-cream-200">{label}</dt>
        <dd className="font-display text-2xl font-semibold tabular-nums">{number}</dd>
      </div>)}</dl>
      <p className="mt-1 text-xs text-cream-200">{teammateNames.length > 0 && <>With {teammateNames.join(', ')} · </>}Playing handicap {card.handicap_used}</p>
    </div>

    {readOnly ? <div className="rounded-xl bg-forest-900/10 p-4">
      <h2 tabIndex={-1} ref={heading} className="flex items-center gap-2 font-semibold text-forest-900">
        <CheckCircle2 className="size-5" aria-hidden="true" />{locked ? 'Score submitted' : 'Score entry closed'}
      </h2>
      <p className="mt-2 text-sm text-charcoal-600">{locked ? 'Your weekly score is recorded and this card is locked.' : 'Your saved scores are shown below.'} <Link className="underline" to="/privacy#commissioner-contact">Contact the commissioner</Link> for a correction.</p>
    </div> : reviewing ? <section aria-labelledby="review-heading">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="review-heading" ref={heading} tabIndex={-1} className="font-display text-2xl font-semibold">Review your scorecard</h2><Button variant="outline" aria-pressed={showEdits || invalidHoles.length > 0} disabled={pending || invalidHoles.length > 0} onClick={() => setShowEdits(current => !current)}>{showEdits ? "Hide edit controls" : "Edit scores"}</Button></div>
      <p className="mt-1 text-sm text-charcoal-600">Check every hole. The card is final once submitted.</p>
      {reviewRevision !== card.revision && <p role="alert" className="mt-2 text-sm text-destructive">Your card changed on another device. Check the updated scores before submitting.</p>}
    </section> : <Card className="content-card">
      <CardContent className="space-y-3 p-3 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 ref={heading} tabIndex={-1} className="whitespace-nowrap font-display text-2xl font-semibold">Hole {hole.number}{hole.number <= 9 && ' of 9'}</h2>
            <p className="text-sm">Par {hole.par} · Max {max}</p>
          </div>
          <div className="pt-1 text-right text-sm text-charcoal-600"><p>{hole.yards} yd</p><p>Stroke index {hole.handicapIndex}</p></div>
        </div>
        {holeRule(game,index) && <p className="rounded-lg bg-cream-100 p-2 text-sm font-semibold">{holeRule(game,index)}</p>}
        <fieldset disabled={pending} className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Gross score</legend>
          <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem_auto] items-center gap-1.5 sm:gap-2">
            <Button type="button" variant="outline" className="size-11 px-0" aria-label="Subtract one stroke" disabled={value === '' || value <= 1} onClick={() => updateDraft(Math.max(1, Number(value) - 1))}><Minus /></Button>
            <input aria-label={`Gross score for hole ${hole.number}`} type="number" inputMode="numeric" min="1" max={max} step="1" value={value} placeholder="—" onChange={event => updateDraft(event.target.value === '' ? '' : Number(event.target.value))} className="min-h-12 min-w-0 w-full rounded-xl border bg-background text-center font-display text-4xl tabular-nums" />
            <Button type="button" variant="outline" className="size-11 px-0" aria-label="Add one stroke" disabled={value >= max} onClick={() => updateDraft(Math.min(max, Number(value) + 1))}><Plus /></Button>
            <Button type="button" variant="outline" className="px-3" onClick={() => updateDraft(hole.par)}>Use par ({hole.par})</Button>
          </div>
          <p className="text-sm text-charcoal-600">Net {valid ? Number(value) - strokes : '—'} · {strokes === 0 ? 'No handicap strokes' : strokes > 0 ? `You get ${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}` : `You give back ${-strokes} ${strokes === -1 ? 'stroke' : 'strokes'}`}</p>
          {value !== '' && !valid && <p className="text-sm text-destructive">Enter a whole number from 1 to {max}.</p>}
          <Button className="score-save-action w-full bg-cta-500 text-forest-950 hover:bg-cta-400" disabled={!valid || conflict} onClick={() => act('save')}>{pending ? 'Saving…' : stepLabel}</Button>
        </fieldset>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-charcoal-600">{dirty ? 'Unsaved on this device' : card.gross_scores[index] == null ? 'No score entered' : 'Saved to the scorecard'}</p>
          {dirty && <Button variant="ghost" size="sm" disabled={pending} onClick={discardDraft}>Discard edit</Button>}
        </div>
        {missingHoles.length > 0 && <p className="text-sm text-charcoal-600">Holes remaining · {missingHoles.map(item => item.number).join(', ')}</p>}
        <nav aria-label="Scorecard holes" className="grid grid-cols-5 gap-2 sm:grid-cols-9">
          {card.holes.map((item, i) => <button key={item.number} disabled={pending || dirty} aria-label={`Go to hole ${item.number}`} aria-current={i === index ? 'step' : undefined} onClick={() => choose(i)} className={`min-h-12 rounded-lg border text-xs ${i === index ? 'border-forest-900 bg-forest-900 text-white' : 'bg-cream-100'}`}>
            <span className="block">{item.number}</span><strong>{card.gross_scores[i] ?? '·'}</strong>
          </button>)}
        </nav>
        {summary.complete && <Button variant="outline" className="w-full" disabled={pending || dirty} onClick={() => { nextFocus.current = true; setReviewRevision(card.revision); }}>Review scorecard</Button>}
      </CardContent>
    </Card>}

    {conflict && !readOnly && <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
      <p>The shared card changed. Hole {hole.number} shows {card.gross_scores[index] ?? 'no saved score'} on the card and {draft === '' ? 'an empty entry' : draft} on this device.</p>
      <Button variant="outline" onClick={() => { draftRevision.current = card.revision; updateDraft(draft); setAcceptedRevision(card.revision); setError(''); setAnnouncement('Local score is ready to save against the latest card.'); }}>Keep my edit</Button>
      <Button variant="ghost" onClick={discardDraft}>Use shared score</Button>
    </div>}
    {(reviewing || readOnly) && <ScorecardTable card={card} onEdit={!readOnly && !pending && (showEdits || invalidHoles.length > 0) ? choose : null} />}
    {error && !readOnly && <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 p-4 text-sm">
      <p className="text-destructive">{error}</p>
      <p>{dirty ? 'Your edit is still on this device.' : 'Saved scores are still on the card.'}</p>
      <Button variant="outline" disabled={pending} onClick={async () => { if (await refresh()) setError(''); }}>Reload latest card</Button>
    </div>}
    {reviewing && !readOnly && <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-xl border bg-background p-3 lg:bottom-3">
      {invalidHoles.length > 0 && <p role="alert" className="text-sm text-destructive">Update holes {invalidHoles.map(item => item.number).join(', ')} to meet the score limit before submitting.</p>}
      {reviewRevision !== card.revision && <Button variant="outline" className="w-full" onClick={() => setReviewRevision(card.revision)}>I’ve reviewed the updated card</Button>}
      <Button className="w-full" disabled={pending || !summary.complete || invalidHoles.length > 0 || reviewRevision !== card.revision} onClick={() => act('submit')}>{pending ? 'Submitting…' : 'Submit score & lock card'}</Button>
      <p className="text-center text-xs text-charcoal-600">{card.team_id ? 'Submits the shared score for your whole team.' : 'Submits your final score for this week.'} You cannot edit after submitting.</p>
    </div>}
    {!dirty && !pending && <Button asChild variant="outline" className="w-full"><Link to={resultsUrl}>View weekly results</Link></Button>}
  </div>;
}
