import { stripeUrl as receiptUrl, checkoutResult, checkoutNotice, refundLabel } from '../lib/payment-display';
import { DUES_PRODUCT } from '../lib/dues-product.js';
import { paymentRequestErrorMessage } from '../lib/payment-errors.js';
import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { formatMoney } from '../lib/ledger';

async function request(path, options = {}) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to view payments.');
  const response = await fetch(path, { ...options, headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(paymentRequestErrorMessage(result));
  return result;
}
export default function StripePayments({ playerId, commissioner = false }) {
  const { isDemo } = usePlayerSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const returned = new URLSearchParams(window.location.search).get('checkout');
  const verifying = returned === 'returned' && !commissioner && !isDemo;
  const [verificationEnded, setVerificationEnded] = useState(false);
  useEffect(() => {
    let active = true;
    setData(null); setError('');
    if (isDemo || !supabase) return;
    const controller = new AbortController();
    let timeout, attempt = 0;
    setVerificationEnded(false);
    const load = async () => {
      try {
        const value = await request('/api/payments' + (commissioner ? `?player_id=${encodeURIComponent(playerId)}` : ''), { signal: controller.signal });
        if (!active) return;
        setData(value);
        if (verifying && ['pending', 'unpaid', null, undefined].includes(value.dues_status) && ++attempt < 5) {
          timeout = setTimeout(load, 2500);
        } else {
          setVerificationEnded(true);
        }
      } catch (cause) {
        if (active) { setError(cause.message); setVerificationEnded(true); }
      }
    };
    void load();
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [playerId, commissioner, isDemo, revision, verifying]);
  async function checkout() {
    setBusy(true); setError('');
    try {
      const result = await request('/api/checkout', { method: 'POST', body: '{}' });
      const outcome = checkoutResult(result);
      if (outcome.url) window.location.assign(outcome.url);
      else {
        setNotice(checkoutNotice(outcome.status));
        setBusy(false); setRevision(value => value + 1);
      }
    } catch (cause) { setError(cause.message); setBusy(false); }
  }
  if (!commissioner && !returned && (isDemo || data?.dues_status === 'paid' || data?.enabled === false && !data?.orders?.length)) {
    return <Card><CardContent className="space-y-2 p-4">
      <h2 className="font-display text-xl font-semibold">{DUES_PRODUCT.season} league dues</h2>
      <p className="text-sm">{isDemo ? 'Online dues payments are unavailable in this demo.' : data.dues_status === 'paid' ? 'Paid in full.' : 'Online payment collection is currently unavailable.'}</p>
      {(data?.orders ?? []).filter(order => receiptUrl(order.receipt_url)).map(order => <a key={order.id} className="mr-4 inline-flex min-h-11 items-center text-sm underline" href={receiptUrl(order.receipt_url)} target="_blank" rel="noopener noreferrer">View Stripe receipt</a>)}
    </CardContent></Card>;
  }
  return <Card><CardContent className="space-y-4 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-semibold">{data?.enabled ? DUES_PRODUCT.name : 'Stripe payment history'}</h2>{data?.mode === 'test' && <Badge variant="secondary">Stripe test mode · No real money</Badge>}</div>
    {data?.enabled && <><p className="text-sm"><strong className="text-2xl">{formatMoney(DUES_PRODUCT.amount_cents)}</strong> per player · {DUES_PRODUCT.season} season</p>
    <p className="text-sm text-charcoal-600">One payment for the year. No automatic renewal.</p></>}
    {returned === 'cancelled' && !commissioner && <p role="status" className="text-sm">Checkout closed. Your current payment status is shown below.</p>}
    {verifying && <p role="status" className="text-sm">{data?.dues_status === 'paid' ? 'Payment confirmed. See your payment details below.' : !verificationEnded ? 'Checking your payment with Stripe…' : ['review_required', 'disputed', 'refunded', 'partially_refunded'].includes(data?.dues_status) ? 'Your payment needs attention. Check the status below.' : 'Payment is still unconfirmed. Refresh payments to check again.'}</p>}
    {isDemo ? <p className="text-sm">Payments are unavailable in this demo.</p> : <>
      {notice && !verifying && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {!data && !error && <p role="status" className="text-sm">Loading payments…</p>}
      {data && <>
        {data.membership !== 'substitute' && data.dues_status && <p className="text-sm">{data.mode === 'test' ? 'Test payment status' : 'Dues status'}: <strong>{data.dues_status.replaceAll('_', ' ')}</strong></p>}
        {data.membership !== 'substitute' && data.dues_status === 'review_required' && <p className="text-sm">Please contact the commissioner to confirm your existing payment before paying again.</p>}
        {!data.enabled && data.membership !== 'substitute' && <p className="text-sm text-charcoal-600">Annual dues are separate from membership deposits. Dues collection is closed.</p>}
        {!commissioner && data.enabled && !['paid','pending','partially_refunded','refunded','disputed','review_required'].includes(data.dues_status) && <Button className="h-11 w-full" onClick={checkout} disabled={busy || verifying && !verificationEnded}>{busy ? 'Opening Checkout…' : data.mode === 'test' ? 'Test $180 dues checkout' : 'Pay 2027 dues · $180'}</Button>}
        <ul className="divide-y divide-border">{(data.orders ?? []).map(order => <li key={order.id} className="space-y-2 py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{order.product_name ? `${order.product_name} · ` : ''}{formatMoney(order.amount_cents)}</span><Badge variant="secondary">{order.status.replaceAll('_', ' ')}</Badge></div><p className="text-xs text-charcoal-600">{new Date(order.created_at).toLocaleDateString()} · {order.livemode === true ? 'Stripe payment' : 'Test transaction · excludes real balances'}</p>{order.dispute_status && <p className="text-sm">Dispute: {order.dispute_status.replaceAll('_', ' ')}{order.status === 'disputed' ? ' · Commissioner reconciliation required' : ''}</p>}{order.refunded_cents > 0 && <p className="text-sm">Refunded: {formatMoney(order.refunded_cents)}</p>}{(order.refunds ?? []).map(refund => <p key={refund.id} className="text-sm">{refundLabel(refund.status)}: {formatMoney(refund.amount_cents)}</p>)}{receiptUrl(order.receipt_url) && <a className="inline-flex min-h-11 items-center text-sm underline" href={receiptUrl(order.receipt_url)} target="_blank" rel="noopener noreferrer">View Stripe receipt</a>}</li>)}</ul>
        {!data.orders?.length && <p className="text-sm text-charcoal-600">No Stripe payment history yet.</p>}
      </>}
      <Button variant="outline" className="h-11" disabled={busy} onClick={() => setRevision(value => value + 1)}>Refresh payments</Button>
    </>}
  </CardContent></Card>;
}
