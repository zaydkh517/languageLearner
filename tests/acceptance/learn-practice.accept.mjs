// Acceptance: a learner's first sessions. Learn tab, Practice tab, saving, and Word Bank.
// Run: npm run test:accept   (needs Chrome)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, chromeAvailable } from '../helpers/browser.mjs';
import { data } from '../helpers/env.mjs';

const skip = !chromeAvailable && 'Chrome not found (set CHROME_PATH)';
let b;
before(async () => { if (!skip) b = await launch(); });
after(async () => { if (b) try { assert.deepEqual(b.problems, [], 'browser errors (including CSP violations)'); } finally { await b.close(); } });
const headerXp = () => b.text('#stats');

test('LEARN: a new learner sees the word of the day, an empty goal ring and the word counts', { skip }, async () => {
  await b.fresh();
  const t = await b.text();
  assert.match(t, /WORD OF THE DAY/i); assert.match(t, /0\/10/); assert.match(t, /Answer a card to start a streak/i);
  assert.match(t, new RegExp(`${data.words.length} words`));
  assert.equal(await b.count('nav button'), 6);
});

test('LEARN: the Practice and Grammar shortcuts open those tabs', { skip }, async () => {
  await b.fresh();
  await b.click('Grammar', '#view'); assert.equal(await b.run(`document.querySelector('nav .on').dataset.t`), 'grammar');
  await b.tab('learn'); await b.click('Practice', '#view'); assert.equal(await b.run(`document.querySelector('nav .on').dataset.t`), 'practice');
});

test('PRACTICE: nothing is due at first, and the learner chooses to start new words', { skip }, async () => {
  await b.fresh(); await b.tab('practice');
  const t = await b.text();
  assert.match(t, /Nothing due right now/i); assert.match(t, /Learn 5 new words/i); assert.match(t, /Learn 10 new words/i);
  assert.doesNotMatch(t, /Review ahead/i, 'nothing to review ahead on day one');
});

test('PRACTICE: learn 5 words — reveal, got it, again — then the summary, XP, streak and goal ring update', { skip }, async () => {
  await b.fresh(); await b.tab('practice');
  await b.click('Learn 5 new words');
  assert.equal(await b.run(`document.querySelectorAll('.flash').length`), 1);
  const first = await b.text('.flash .ur');
  assert.equal(first, data.words[0].ur, 'first card is the first word in the bank');
  assert.ok(!(await b.text('.flash')).includes(data.words[0].en), 'the answer is hidden until revealed');

  await b.click('Show answer');
  assert.ok((await b.text('.flash')).includes(data.words[0].en)); assert.match(await b.text('.flash'), /Punjabi:/i);
  assert.match(await b.text('.flash'), /Example sentences unlock at Proficient/i);
  await b.click('Got it');
  assert.match(await headerXp(), /10/);

  await b.click('Show answer'); await b.click('Again');   // card 2 missed: comes back later in this session
  assert.equal(await b.run(`__app.store.session.queue.length`), 4, '3 left + the missed one');
  for (let i = 0; i < 4; i++) { await b.click('Show answer'); await b.click('Got it'); }

  const t = await b.text();
  assert.match(t, /Session complete/i); assert.match(t, /5 right · 1 missed/);
  assert.match(t, /Review ahead/i);
  const s = await b.state();
  assert.equal(Object.keys(s.cards).length, 5); assert.equal(s.streak, 1); assert.equal(s.goalCount, 6);

  await b.tab('learn');
  assert.match(await b.text(), /6\/10/); assert.match(await b.text(), /1-day streak/);
});

test('PRACTICE: progress survives closing and reopening the app', { skip }, async () => {
  await b.fresh(); await b.tab('practice'); await b.click('Learn 5 new words');
  await b.click('Show answer'); await b.click('Got it');
  const before = await b.state();
  await b.reload();
  const after = await b.state();
  assert.deepEqual(after.cards, before.cards); assert.equal(after.xp, 10);
  assert.match(await headerXp(), /10/);
});

test('PRACTICE: practicing early ("review ahead") gives 2 XP and does not raise mastery', { skip }, async () => {
  await b.fresh(); await b.tab('practice'); await b.click('Learn 5 new words');
  for (let i = 0; i < 5; i++) { await b.click('Show answer'); await b.click('Got it'); }
  const xp = (await b.state()).xp, boxes = Object.values((await b.state()).cards).map(c => c.box);
  assert.equal(xp, 50);
  await b.click('Review ahead');
  await b.click('Show answer'); await b.click('Got it');
  const s = await b.state();
  assert.equal(s.xp, 52); assert.deepEqual(Object.values(s.cards).map(c => c.box), boxes);
});

test('PRACTICE: a missed word shows as "needs work" in the Word Bank until answered right', { skip }, async () => {
  await b.fresh(); await b.tab('practice'); await b.click('Learn 5 new words');
  await b.click('Show answer'); await b.click('Again');
  await b.tab('words');
  await b.run(`document.querySelector('#levelFilter').value = 'needs work'; resetWordList()`);
  assert.equal(await b.count('#wordList .card.word'), 1);
});

test('WORD BANK: pages 50 at a time and "Show more" shows the rest', { skip }, async () => {
  await b.fresh(); await b.tab('words');
  assert.equal(await b.count('#wordList .card.word'), 50);
  assert.match(await b.text('#wordList'), new RegExp(`Show more \\(${data.words.length - 50} left\\)`, 'i'));
  await b.click('Show more'); assert.equal(await b.count('#wordList .card.word'), 100);
});

test('WORD BANK: search, part-of-speech and level filters narrow the list', { skip }, async () => {
  await b.fresh(); await b.tab('words');
  const set = (id, v) => b.run(`(() => { const e = document.querySelector('${id}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event(e.tagName === 'INPUT' ? 'input' : 'change')); })()`);
  await set('#search', 'water'); const hits = await b.count('#wordList .card.word'); assert.ok(hits >= 1 && hits < 10);
  assert.match(await b.text('#wordList'), /water/i);
  await set('#search', 'zzzqq'); assert.equal(await b.count('#wordList .card.word'), 0); assert.match(await b.text('#wordList'), /0 words/);
  await set('#search', ''); await set('#posFilter', 'verb');
  const verbs = data.words.filter(w => w.pos === 'verb').length;
  assert.match(await b.text('#wordList'), new RegExp(`${verbs} words`));
  await set('#levelFilter', 'mastered'); assert.equal(await b.count('#wordList .card.word'), 0);
});

test('WORD BANK: example sentences stay locked until a word is Proficient', { skip }, async () => {
  await b.fresh(); await b.tab('words');
  assert.equal(await b.count('#wordList .example'), 0); assert.match(await b.text('#wordList'), /unlock at Proficient/i);
  const id = data.words[0].id;
  await b.run(`__app.store.state.cards['${id}'] = { box: 3, due: Date.now() + 1e9, right: 3, wrong: 0, miss: false }; __app.store.save(); showTab('words')`);
  assert.ok(await b.count('#wordList .example') >= 1);
  assert.ok(await b.count('#wordList .example') <= 3, 'at most three examples');
});

test('NAVIGATION: every bottom-nav button opens its own screen and highlights itself', { skip }, async () => {
  await b.fresh();
  for (const t of ['practice', 'words', 'grammar', 'guide', 'profile', 'learn']) {
    await b.tab(t);
    assert.equal(await b.run(`document.querySelector('nav .on').dataset.t`), t);
    assert.ok((await b.text()).length > 30, t);
  }
});
