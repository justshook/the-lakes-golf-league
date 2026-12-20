import { REGISTRATION } from '../src/lib/dues-product.js';

// Called only after sessionSnapshot matches a paid registration to the order.
// Never serialize the Stripe object, its customer or billing details.
export function leagueReceipt(charge) {
  if (!charge?.paid || charge.amount !== REGISTRATION.amount_cents || charge.currency !== REGISTRATION.currency ||
      charge.disputed || charge.refunded || charge.amount_refunded > 0 || !Number.isSafeInteger(charge.created)) return null;
  const card = charge.payment_method_details?.card;
  return {
    number: charge.receipt_number || null,
    paidAt: new Date(charge.created * 1000).toISOString(),
    amount: charge.amount,
    card: card && /^\d{4}$/.test(card.last4) ? { brand: card.brand, last4: card.last4 } : null,
  };
}
