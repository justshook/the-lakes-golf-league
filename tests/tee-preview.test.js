import test from 'node:test';
import assert from 'node:assert/strict';
import { savePreview, readPreview, clearPreview } from '../src/lib/tee-preview.js';
import { roundDetails } from '../src/lib/round-details.js';

test('saved tee times are account-specific, expire, and clear on absence or sign-out', () => {
  const storage = new Map();
  const now = Date.parse('2027-05-02T16:00:00Z');
  globalThis.localStorage = {
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  try {
    savePreview('a', '2027-05-03', '4:20 PM', now);
    assert.equal(readPreview('a', now).time, '4:20 PM');
    assert.equal(readPreview('b', now), null);
    assert.equal(readPreview(null, now), null);
    assert.equal(readPreview('a', now + 86400000), null);
    savePreview('a', '2027-05-01', '4:20 PM', now);
    assert.equal(readPreview('a', now), null);
    savePreview('a', '2027-05-03', null, now);
    assert.equal(storage.size, 0);
    savePreview('a', '2027-05-03', '4:30 PM', now);
    clearPreview();
    assert.equal(readPreview('a', now), null);
  } finally { delete globalThis.localStorage; }
});

test('weekly snapshot retains the published draw and cancellation state', () => {
  const row = { week_id: '20270503', date: '2027-05-03', status: 'published',
    rule_snapshot: { seasonWeek: 1, format: 'individual', nineHoles: 'back' },
    tee_sheet: [{ time: '4:20 PM', players: [1, 2] }] };
  const { week, game } = roundDetails(row);
  assert.deepEqual(week.teeSheet, row.tee_sheet);
  assert.equal(week.nineHoles, 'back');
  assert.equal(game.weekId, week.id);
  assert.equal(roundDetails({ ...row, status: 'cancelled' }).week.weatherCancelled, true);
});
