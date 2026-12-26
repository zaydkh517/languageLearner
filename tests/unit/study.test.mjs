// Practice tab rules: which cards a session contains and how answers move cards between boxes.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const study = await import('../../src/app/study.js');
const { levelOf } = await import('../../src/app/mastery.js');
const { GAPS, DAY, MAX_REVIEWS, AHEAD_SIZE, RETRY_AFTER } = await import('../../src/app/config.js');

const NOW = Date.UTC(2026, 11, 23, 15, 0); // 10 AM US Eastern
const [w0, w1, w2, w3, w4] = data.words;
const reset = (cards = {}, extra = {}) => { store.setState(store.migrate({ ...blankState(), cards, ...extra })); store.setSession(null); };
beforeEach(() => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: NOW }); env.reset(); reset(); });

// ---------- building a session ----------

test('due session: only due cards, oldest first', () => {
  reset({ [w0.id]: card({ due: NOW - 1000 }), [w1.id]: card({ due: NOW - 5000 }), [w2.id]: card({ due: NOW + DAY }) });
  assert.deepEqual(study.buildSession('due').queue.map(w => w.id), [w1.id, w0.id]);
});

test('due session never adds unseen words and is capped', () => {
  const many = Object.fromEntries(data.words.slice(0, MAX_REVIEWS + 15).map(w => [w.id, card({ due: NOW - 1 })]));
  reset(many);
  const s = study.buildSession('due');
  assert.equal(s.queue.length, MAX_REVIEWS);
  assert.equal(s.total, MAX_REVIEWS);
  reset();
  assert.equal(study.buildSession('due').queue.length, 0, 'a new learner has nothing due');
});

test('new session: next unseen words in bank order, exactly n', () => {
  reset({ [w0.id]: card({ due: NOW + DAY }), [w2.id]: card() });
  assert.deepEqual(study.buildSession('new', 3).queue.map(w => w.id), [w1.id, w3.id, w4.id]);
});

test('ahead session: only not-yet-due cards, weakest box first, capped', () => {
  reset({ [w0.id]: card({ box: 4, due: NOW + DAY }), [w1.id]: card({ box: 1, due: NOW + DAY }), [w2.id]: card({ box: 2, due: NOW - 1 }) });
  assert.deepEqual(study.buildSession('ahead').queue.map(w => w.id), [w1.id, w0.id]);
  reset(Object.fromEntries(data.words.slice(0, AHEAD_SIZE + 5).map(w => [w.id, card({ due: NOW + DAY })])));
  assert.equal(study.buildSession('ahead').queue.length, AHEAD_SIZE);
});

test('verified-only mode keeps unapproved words out of every session kind', () => {
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: ['w:' + w1.id] });
  reset({ [w0.id]: card({ due: NOW - 1 }) }, { verifiedOnly: true });
  assert.equal(study.buildSession('due').queue.length, 0);
  assert.deepEqual(study.buildSession('new', 5).queue.map(w => w.id), [w1.id]);
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
});

test('unknown session kind is an empty session, not a crash', () => {
  assert.deepEqual(study.buildSession('bogus').queue, []);
});

// ---------- grading ----------

const start = (ids, kind = 'new') => { study.startSession(kind, ids.length); return store.session; };

test('right answer on a due card: next box, scheduled by GAPS, +10 XP', () => {
  start([w0.id]);
  study.grade(true);
  const c = store.state.cards[w0.id];
  assert.equal(c.box, 1);
  assert.equal(c.due, NOW + GAPS[1]);
  assert.equal(c.right, 1);
  assert.equal(store.state.xp, 10);
  assert.equal(levelOf(w0.id), 'basic');
});

test('box never goes above the top box', () => {
  reset({ [w0.id]: card({ box: 5, due: NOW - 1 }) });
  study.startSession('due');
  study.grade(true);
  assert.equal(store.state.cards[w0.id].box, 5);
  assert.equal(levelOf(w0.id), 'mastered');
});

test('practicing EARLY gives 2 XP and never raises the box (mastery must mean something)', () => {
  reset({ [w0.id]: card({ box: 2, due: NOW + DAY }) });
  study.startSession('ahead');
  study.grade(true);
  const c = store.state.cards[w0.id];
  assert.equal(c.box, 2);
  assert.equal(c.due, NOW + DAY, 'schedule is untouched');
  assert.equal(store.state.xp, 2);
});

test('wrong answer: box drops by 2 (not below 0), card is due now and marked "needs work"', () => {
  reset({ [w0.id]: card({ box: 4, due: NOW - 1 }), [w1.id]: card({ box: 1, due: NOW - 1 }) });
  study.startSession('due');
  study.grade(false); // first in queue = oldest due; both equal, order is stable
  const first = Object.values(store.state.cards).find(c => c.miss);
  assert.ok(first.box === 2 || first.box === 0);
  assert.equal(first.due, NOW);
  assert.equal(first.wrong, 1);
  assert.equal(store.state.xp, 0);
});

test('a missed card is put back RETRY_AFTER cards later, or at the end of a short queue', () => {
  start([], 'new'); // empty on purpose
  const long = { queue: data.words.slice(0, 6), total: 6, right: 0, wrong: 0 };
  store.setSession(long);
  const missed = long.queue[0];
  study.grade(false);
  assert.equal(store.session.queue[RETRY_AFTER].id, missed.id);
  assert.equal(store.session.queue.length, 6, 'nothing is lost');
  const short = { queue: data.words.slice(0, 2), total: 2, right: 0, wrong: 0 };
  store.setSession(short);
  study.grade(false);
  assert.equal(store.session.queue.at(-1).id, data.words[0].id);
});

test('"needs work" lasts until the next right answer', () => {
  reset({ [w0.id]: card({ box: 3, due: NOW - 1 }) });
  study.startSession('due');
  study.grade(false);
  assert.equal(levelOf(w0.id), 'needs work');
  study.grade(true);
  assert.notEqual(levelOf(w0.id), 'needs work');
  assert.equal(store.state.cards[w0.id].miss, false);
});

test('session counters and the practice screen follow the answers', () => {
  const s = start([w0.id, w1.id, w2.id]);
  study.grade(true); study.grade(false);
  assert.deepEqual([s.right, s.wrong, s.total], [1, 1, 3]);
  assert.match(env.view.innerHTML, /flash/);
});

test('finishing every card shows the summary with the next-step choices', () => {
  start([w0.id, w1.id]);
  study.grade(true); study.grade(true);
  assert.match(env.view.innerHTML, /Session complete/);
  assert.match(env.view.innerHTML, /2 right · 0 missed/);
  assert.match(env.view.innerHTML, /Learn 5 new words/);
  assert.match(env.view.innerHTML, /Review ahead/);
});

test('nothing due: says so and still offers new words', () => {
  study.openPractice();
  assert.match(env.view.innerHTML, /Nothing due right now/);
  assert.match(env.view.innerHTML, /Learn 5 new words/);
});

// ---------- streak and daily goal ----------

test('first answer starts a streak of 1; a second answer the same day does not add to it', () => {
  start([w0.id, w1.id]);
  study.grade(true); study.grade(true);
  assert.equal(store.state.streak, 1);
  assert.equal(store.state.goalCount, 2);
});

test('answering the day after extends the streak and updates the best', () => {
  const day = store.today();
  reset({}, { streak: 3, last: day - 1, best: 3 });
  start([w0.id]);
  study.grade(true);
  assert.equal(store.state.streak, 4);
  assert.equal(store.state.best, 4);
});

test('missing a day restarts the streak at 1 but keeps the best', () => {
  reset({}, { streak: 6, last: store.today() - 2, best: 6 });
  start([w0.id]);
  study.grade(true);
  assert.equal(store.state.streak, 1);
  assert.equal(store.state.best, 6);
});

test('the daily goal counter resets on a new local day', () => {
  reset({}, { goalDay: store.today() - 1, goalCount: 9 });
  start([w0.id]);
  study.grade(true);
  assert.equal(store.state.goalDay, store.today());
  assert.equal(store.state.goalCount, 1);
});

test('every answer is saved to localStorage', () => {
  start([w0.id]);
  study.grade(true);
  assert.equal(JSON.parse(env.storage.learnurdu1).cards[w0.id].right, 1);
});
