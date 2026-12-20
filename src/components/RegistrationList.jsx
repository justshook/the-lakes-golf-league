import React, { useState } from 'react';
import { registration } from '../services/registration';
import { Button } from './ui/button';
import { Card } from './ui/card';

function downloadInvites(rows) {
  const csvCell = value => {
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"','""') + '"';
  };
  const lines = rows.filter(r => r.email && r.link && r.status === 'unpaid')
    .map(r => [r.name, r.name.trim().split(/\s+/)[0], r.email, r.link].map(csvCell).join(','));
  if (!lines.length) throw new Error('No invitations are ready.');
  const url = URL.createObjectURL(new Blob([['Name,FirstName,Email,RegistrationLink', ...lines].join('\r\n')], { type:'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'private-2027-invitations.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function RegistrationList() {
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load(exporting = false) {
    setBusy(true);
    setError('');
    try {
      const data = await registration(exporting ? 'export' : 'list');
      if (exporting) downloadInvites(data.rows);
      else setReport(data);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  const rows = report?.rows || [];
  const paid = type => rows.filter(row => row.status === 'paid' && row.registration_type === type).length;
  const unfinished = rows.filter(row => row.status === 'paid' && !row.profile_complete);
  const missing = rows.filter(r => !r.ready);
  const ready = rows.filter(r => r.ready && r.status === 'unpaid').length;

  return <Card className="space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl font-semibold">2027 registration</h2>
      <Button variant="outline" disabled={busy} onClick={() => load()}>{report ? 'Refresh registration' : 'Review invitations'}</Button>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {report && <>
      <p className="font-semibold">{report.mode === 'test' ? 'Test mode · No real spots reserved' : 'Live mode'} · {report.enabled ? 'Open' : 'Closed'}</p>
      <p>{paid('full-time')} of 48 full-time members paid · {paid('substitute')} substitutes paid</p>
      {report.mode === 'live' && unfinished.length > 0 && <p className="rounded-lg bg-cream-200 p-3">
        Paid, profile still needed · {unfinished.map(r=>r.name).join(', ')}
      </p>}
      {missing.length > 0 && <p className="rounded-lg bg-amber-100 p-3">Check the roster email for {missing.map(r=>r.name).join(', ')}. They’re excluded from the export.</p>}
      <details>
        <summary className="cursor-pointer py-2 font-semibold">View all {rows.length} players</summary>
        <ul className="divide-y">{rows.map((row,i) => <li className="flex flex-wrap justify-between gap-2 py-3" key={i}>
          <span>{row.name}</span><span>{row.registration_type || 'No selection'} · {row.status.replaceAll('_',' ')}{row.profile_complete && ' · profile complete'}</span>
        </li>)}</ul>
      </details>
      <p>Use the private CSV for a mail merge. Put each player’s RegistrationLink behind one button. Keep the file private. Downloading sends no email.</p>
      {report.commissionerOnly ? <p>Commissioner checkout only. Invitations will be available when registration opens to the roster.</p> : report.mode === 'live' && report.enabled
        ? <Button disabled={busy || !ready} onClick={() => load(true)}>Download {ready} personal links</Button>
        : <p>Invitation export opens with live registration.</p>}
    </>}
  </Card>;
}
