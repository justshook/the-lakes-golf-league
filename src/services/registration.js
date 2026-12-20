import { supabase } from '../supabaseClient';
import { paymentRequestErrorMessage } from '../lib/payment-errors';

export async function registration(action, params = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (action !== 'invite') {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Please sign in again.');
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const response = await fetch('/api/registration', {
    method: 'POST', headers, body: JSON.stringify({ action, ...params }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (result?.code === 'full') throw Object.assign(new Error('The last full-time spot was just taken. You can still choose substitute.'), { code: 'full' });
    if (result?.code === 'selected') throw new Error('You already started checkout. Please check your selection below.');
    throw new Error(paymentRequestErrorMessage(result));
  }
  return result;
}
