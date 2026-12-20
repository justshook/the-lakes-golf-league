import { leagueReceipt } from '../server/league-receipt.js';
import { REGISTRATION } from '../src/lib/dues-product.js';
import { sessionSnapshot, createRegistration, fail, getServices, PaymentError, requireOrigin, respond, rpc, verifiedUser } from '../server/payments.js';

async function registrationStatus({ db, stripe, config }, args) {
  const { _receipt_order: orderId, ...status } = await rpc(db, 'league_registration_status', args);
  if (status.status !== 'paid' || !orderId || !stripe) return status;
  try {
    const order = await rpc(db, 'league_find_payment_order', { p_order: orderId });
    if (!order?.session_id || order.id !== orderId || order.status !== 'paid' ||
        order.user_id !== args.p_user || order.product_id !== REGISTRATION.id ||
        order.registration_type !== status.membership || order.livemode !== config.livemode ||
        order.account_id !== config.account) return status;
    const session = await stripe.checkout.sessions.retrieve(order.session_id, { expand: ['payment_intent.latest_charge'] });
    const verified = sessionSnapshot(session, order, config);
    if (verified.status === 'paid') status.leagueReceipt = leagueReceipt(session.payment_intent.latest_charge);
  } catch {
    // A temporary receipt lookup failure must never hide a confirmed membership or trigger another checkout.
  }
  return status;
}

export async function registrationRequest(req, services) {
  const { db, config } = services;
  requireOrigin(req, config);
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PaymentError('Invalid request.');
  const fields = Object.keys(body);
  const { action } = body;
  if (action === 'invite' && fields.length === 2 && typeof body.token === 'string' &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.token)) {
    const hint = await rpc(db, 'league_registration_hint', { p_token: body.token });
    if (!hint) throw new PaymentError('Invitation unavailable.', 404);
    return hint;
  }
  const user = await verifiedUser(req, db);
  const { commissionerOnly } = config;
  const enabled = config.registrationEnabled && (!commissionerOnly || user.app_metadata?.league_role === 'admin');
  if (action === 'reserve' && fields.length === 2) {
    if (!enabled) throw new PaymentError('Registration is closed.', 403);
    return createRegistration(services, user, body.membership);
  }
  if (fields.length !== 1) throw new PaymentError('Invalid request.');
  const args = { p_user: user.id, p_live: config.livemode };
  const flags = { mode: config.mode, enabled, commissionerOnly };
  if (action === 'status') return { ...await registrationStatus(services, args), ...flags };
  if (action === 'list' || action === 'export') {
    if (action === 'export' && config.livemode && (!enabled || commissionerOnly)) {
      throw new PaymentError('Roster invitations are closed.', 403);
    }
    const rows = await rpc(db, 'league_registration_list', { ...args, p_issue: action === 'export' });
    return { ...flags, rows: rows.map(({ token, ...row }) => ({
      ...row, link: token ? `${config.origin}/join#invite=${token}` : null,
    })) };
  }
  throw new PaymentError('Invalid request.');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return respond(res, 405, { error: 'Method not allowed.' }); }
  try { respond(res, 200, await registrationRequest(req, getServices())); }
  catch (error) { fail(res, error); }
}
