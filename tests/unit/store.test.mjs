// Saved progress: migration of old saves, the local-day rule, and saving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, blankState, card } from '../helpers/env.mjs';

const env = installDom();
const store = await import('../../src/app/store.js');
const { DAY, STORAGE_KEY } = await import('../../src/app/config.js');

test('migrate: old "due in whole days" becomes a millisecond timestamp', () => {
  const s = store.migrate({ ...blankState(), cards: { a: card({ due: 20000 }), b: card({ due: 1.7e12 }) } });
  assert.equal(s.cards.a.due, 20000 * DAY);
  assert.equal(s.cards.b.due, 1.7e12); // already milliseconds: untouched
});

test('migrate: fills every field added in later versions', () => {
  const s = store.migrate({ cards: { a: { box: 2, due: 1.7e12 } }, xp: 0, streak: 4, last: 0 });
  assert.deepEqual([s.cards.a.right, s.cards.a.wrong, s.cards.a.miss], [0, 0, false]);
  assert.deepEqual(s.quiz, { right: 0, wrong: 0 });
  assert.equal(s.verifiedOnly, false);
  assert.equal(s.best, 4, 'best streak starts from the current streak');
  assert.equal(s.goalDay, 0);
  assert.equal(s.goalCount, 0);
  assert.equal(s.profile.goal, 10);
  assert.ok(s.verbs.patterns && s.verbs.modes, 'verb challenge progress exists');
});

test('migrate: never lowers an existing best streak and never wipes progress', () => {
  const s = store.migrate({ ...blankState(), streak: 2, best: 9, cards: { a: card({ box: 3, due: 1.7e12, right: 7 }) } });
  assert.equal(s.best, 9);
  assert.equal(s.cards.a.right, 7);
  assert.equal(s.cards.a.box, 3);
});

test('migrate without cards throws (callers rely on it to reject junk)', () => {
  assert.throws(() => store.migrate({}));
  assert.throws(() => store.migrate(null));
});

test('today(): a day starts at LOCAL midnight, not UTC midnight', () => {
  const dayOf = iso => { const real = Date; globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : [iso])); } }; try { return store.today(); } finally { globalThis.Date = real; } };
  // 7 PM US Eastern on 23 Dec is already 24 Dec in UTC. The local day must not roll over yet.
  assert.equal(dayOf('2026-12-24T00:00:00Z'), dayOf('2026-12-23T15:00:00Z'));
  assert.equal(dayOf('2026-12-24T04:59:00Z'), dayOf('2026-12-23T15:00:00Z')); // 11:59 PM Eastern
  assert.equal(dayOf('2026-12-24T05:00:00Z'), dayOf('2026-12-23T15:00:00Z') + 1); // local midnight
});

test('today() follows DST: the day still starts at local midnight in summer', () => {
  const real = Date;
  globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : ['2026-07-04T03:59:00Z'])); } }; // 11:59 PM EDT on 3 Jul
  const before = store.today();
  globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : ['2026-07-04T04:00:00Z'])); } };
  const after = store.today();
  globalThis.Date = real;
  assert.equal(after, before + 1);
});

test('save() stamps "updated", stores JSON under the right key and notifies the sync hook', () => {
  let notified = 0;
  store.onSave(() => notified++);
  store.setState(store.migrate(blankState()));
  store.state.xp = 42;
  const before = Date.now();
  store.save();
  const saved = JSON.parse(env.storage[STORAGE_KEY]);
  assert.equal(saved.xp, 42);
  assert.ok(saved.updated >= before);
  assert.equal(notified, 1);
});

test('setData builds the verified set and the part-of-speech list', () => {
  store.setData({ words: [{ id: 'a', pos: 'noun' }, { id: 'b', pos: 'verb' }, { id: 'c', pos: 'noun' }], sentences: [], examples: {}, guideData: { topics: [], places: [] }, approved: ['w:a'] });
  assert.deepEqual(store.posList, ['noun', 'verb']);
  assert.ok(store.verified.has('w:a') && !store.verified.has('w:b'));
});
