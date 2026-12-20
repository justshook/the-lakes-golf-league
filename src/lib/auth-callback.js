// Only application-owned destinations may be followed after authentication.
const DESTINATIONS = new Set(['/', '/join', '/profile', '/schedule', '/results', '/results/history', '/money', '/account/password', '/league', '/leaderboard', '/my-week']);
const EMAIL_TYPES = new Set(['email', 'email_change', 'signup', 'magiclink', 'invite', 'recovery']);
const CALLBACK_KEYS = ['code', 'token_hash', 'access_token', 'refresh_token', 'error', 'error_code', 'error_description'];

export function safeAuthDestination(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\s]/.test(value)) return '/';
  const origin = 'https://league.invalid';
  let url;
  try { url = new URL(value, origin); } catch { return '/'; }
  const allowed = DESTINATIONS.has(url.pathname) || /^\/round\/[a-z0-9_-]+$/i.test(url.pathname);
  if (url.origin !== origin || !allowed || url.searchParams.has('next') || url.searchParams.has('returnTo') || hasAuthCallbackParameters(url.search, url.hash)) return '/';
  return url.pathname + url.search + url.hash;
}

// Keep the provider redirect URL fixed to the allowlisted callback. The pending
// destination can also be read by a new tab when the email opens in this browser.
const AUTH_DESTINATION_KEY = 'lakes:auth:return:v1:';
const AUTH_DESTINATION_TTL = 60 * 60 * 1000;

export function rememberAuthDestination(mode, destination) {
  try {
    localStorage.setItem(AUTH_DESTINATION_KEY + mode, JSON.stringify({
      destination: safeAuthDestination(destination), expires: Date.now() + AUTH_DESTINATION_TTL,
    }));
  } catch { /* Signing in can continue when browser storage is unavailable. */ }
}

export function pendingAuthDestination(mode, { clear = false } = {}) {
  try {
    const key = AUTH_DESTINATION_KEY + mode;
    const item = JSON.parse(localStorage.getItem(key));
    if (clear || item?.expires <= Date.now()) localStorage.removeItem(key);
    return item?.expires > Date.now() ? safeAuthDestination(item.destination) : '/';
  } catch { return '/'; }
}

export function hasAuthCallbackParameters(search = '', hash = '') {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  return CALLBACK_KEYS.some(key => query.has(key) || fragment.has(key));
}

export function readAuthCallback(href) {
  const url = new URL(href);
  const query = url.searchParams;
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  const get = key => fragment.get(key) || query.get(key);
  const type = get('type');
  const next = safeAuthDestination(query.get('next'));
  const needsPasswordSetup = type === 'recovery' || type === 'invite' || next === '/account/password';
  return {
    code: query.get('code'), tokenHash: query.get('token_hash'),
    accessToken: fragment.get('access_token'), refreshToken: fragment.get('refresh_token'),
    providerError: get('error_code') || get('error'), type,
    next: needsPasswordSetup ? '/account/password' : next, needsPasswordSetup,
    ...(query.has('returnTo') || needsPasswordSetup && next !== '/' && next !== '/account/password' ? { returnTo: safeAuthDestination(query.get('returnTo') ?? next) } : {}),
  };
}

export function callbackErrorMessage(error) {
  const code = String(error?.code || error?.message || '').toLowerCase();
  if (/otp_expired|expired|invalid.*token|already.*used/.test(code)) {
    return 'This sign-in link has expired or was already used. Request a new link and open the latest email.';
  }
  if (/flow_state|code_verifier|pkce/.test(code)) {
    return 'This sign-in started in another browser or its session expired. Start again in this browser, or sign in with your password.';
  }
  if (/access_denied|cancel/.test(code)) return 'Sign-in was cancelled. You can try again below.';
  if (/email_not_confirmed|unverified/.test(code)) return 'Verify your email before continuing. Open the latest confirmation email.';
  if (/missing_link/.test(code)) return 'This link does not contain a sign-in confirmation. Request a new link from the sign-in page.';
  if (/not_configured/.test(code)) return 'Sign-in is awaiting league setup. Please contact the commissioner.';
  // Do not echo token-bearing URLs or arbitrary provider descriptions into the UI.
  return 'We could not complete this sign-in. Request a new link or try signing in with Google or your password.';
}

function fail(code) { const error = new Error(code); error.code = code; throw error; }
function checked(result) { if (result.error) throw result.error; return result.data; }

export async function completeAuthCallback(client, href) {
  if (!client) fail('not_configured');
  const input = readAuthCallback(href);
  if (input.providerError) fail(input.providerError);
  let data;
  if (input.code) {
    data = checked(await client.auth.exchangeCodeForSession(input.code));
  } else if (input.tokenHash) {
    if (!EMAIL_TYPES.has(input.type)) fail('invalid_token_type');
    data = checked(await client.auth.verifyOtp({ token_hash: input.tokenHash, type: input.type }));
  } else if (input.accessToken || input.refreshToken) {
    if (!input.accessToken || !input.refreshToken) fail('invalid_token_pair');
    data = checked(await client.auth.setSession({ access_token: input.accessToken, refresh_token: input.refreshToken }));
  } else {
    data = checked(await client.auth.getSession());
    if (!data?.session) fail('missing_link');
  }
  if (!data?.session) fail('missing_link');
  const { user } = checked(await client.auth.getUser());
  // confirmed_at also covers phone verification. Roster ownership is based on
  // verified email, matching the database claim and password-update checks.
  if (!user?.email_confirmed_at) fail('email_not_confirmed');
  return { user, next: input.next, needsPasswordSetup: input.needsPasswordSetup, ...(input.returnTo ? { returnTo: input.returnTo } : {}) };
}
