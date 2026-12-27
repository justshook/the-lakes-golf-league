// Never store the roster, account, attendance list, scores, or payment data.
const key = 'lakes:tee-preview:v1';
export function clearPreview() {
  try { localStorage.removeItem(key); } catch { /* Storage is optional. */ }
}
export function savePreview(userId, date, time, now = Date.now()) {
  if (!userId || !date || !time) return clearPreview();
  try { localStorage.setItem(key, JSON.stringify({ userId, date, time, saved: now })); }
  catch { clearPreview(); }
}
export function readPreview(userId, now = Date.now()) {
  if (!userId) return null;
  try {
    const value = JSON.parse(localStorage.getItem(key));
    const age = now - value?.saved;
    if (value?.userId !== userId || !(age >= 0 && age < 86400000)
      || typeof value.time !== 'string' || value.time.length > 32
      || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)
      || value.date < new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })) return null;
    return value;
  } catch { return null; }
}
