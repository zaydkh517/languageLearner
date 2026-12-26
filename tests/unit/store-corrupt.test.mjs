// A damaged save must never silently destroy the learner's progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../helpers/env.mjs';

const GOOD_BUT_BROKEN = JSON.stringify({ cards: { water: null }, xp: 900, streak: 12 }); // valid JSON, bad shape
const env = installDom({ storage: { learnurdu1: GOOD_BUT_BROKEN } });
const store = await import('../../src/app/store.js');

test('a save that cannot be read starts a clean state instead of crashing', () => {
  assert.deepEqual(store.state.cards, {});
  assert.equal(store.state.xp, 0);
});

test('...but the unreadable original is kept aside so it can be recovered', () => {
  assert.equal(env.storage['learnurdu1-corrupt'], GOOD_BUT_BROKEN);
});

test('...and a later save does not delete that copy', () => {
  store.save();
  assert.equal(env.storage['learnurdu1-corrupt'], GOOD_BUT_BROKEN);
});
