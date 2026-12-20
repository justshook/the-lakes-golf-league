// Read-only Vercel production preflight. Never log keys, customer data or API responses.
import { getServices, assertAccount } from '../server/payments.js';
import { REGISTRATION } from '../src/lib/dues-product.js';
const env = process.env;
if (env.VERCEL_ENV !== 'production') process.exit(0);
const ready = (ok, label) => {
  if (!ok) throw new Error('Release check failed for ' + label);
};
const liveKey = /^[sr]k_live_/.test(env.STRIPE_SECRET_KEY || '');
console.log('League release | live key present', liveKey, '| sender matches league mailbox', env.SMTP_USER?.trim().toLowerCase() === 'ahlakesgolf@gmail.com');
ready(env.APP_ORIGIN === 'https://www.lakesleague.com', 'canonical site');
ready(env.VITE_DEMO_MODE !== 'true' && env.VITE_GOOGLE_AUTH_ENABLED === 'true', 'real login');
ready(env.SUPABASE_URL === env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY, 'database settings');
const {config, db, stripe} = getServices();
ready(!config.enabled || config.livemode, 'production payment mode');
ready(!config.duesEnabled, 'annual dues must stay closed during registration');
const {data, error} = await db.rpc('league_registration_hint',{p_token:'00000000-0000-0000-0000-000000000000'});
ready(!error && !data, 'private registration lookup');
if (config.enabled) {
  ready(config.registrationEnabled && config.key.startsWith('rk_live_'), 'restricted live registration key');
  async function checkStripe(label, request) {
    try { return await request(); }
    catch (e) {
      const code = Number.isInteger(e.statusCode) ? ' HTTP ' + e.statusCode : '';
      throw new Error('Release check failed for Stripe ' + label + code);
    }
  }
  await checkStripe('account', () => assertAccount(stripe, config));
  const product = await checkStripe('products', () => stripe.products.retrieve(REGISTRATION.id));
  const lookup = [REGISTRATION.id, REGISTRATION.currency, REGISTRATION.amount_cents].join('-');
  const prices = await checkStripe('prices', () => stripe.prices.list({active:true,limit:2,lookup_keys:[lookup]}));
  const price = prices.data[0];
  const leagueItem = item => item?.livemode && item.active && item.metadata?.application === 'lakes-league'
    && item.metadata.season === String(REGISTRATION.season);
  ready(leagueItem(product) && product.metadata.kind === 'registration' && prices.data.length === 1 &&
    leagueItem(price) && price.product === REGISTRATION.id && price.type === 'one_time' &&
    price.unit_amount === REGISTRATION.amount_cents && price.currency === REGISTRATION.currency, 'one-time registration price');
  // Empty date range checks read permission without retrieving a customer's session.
  await checkStripe('Checkout sessions', () => stripe.checkout.sessions.list({created:{lt:1},limit:1}));
  console.log('League release | verified restricted account, one-time registration price and Checkout read access');
}
console.log('League release | database and auth settings checked | registration', config.registrationEnabled ? (config.commissionerOnly ? 'commissioner' : 'roster') : 'closed', '| dues closed');
