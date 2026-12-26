// Every tab renders from every kind of saved state, and the word bank filters and pages correctly.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store, render } = await bootApp(env);
const tabsMod = await import('../../src/app/tabs.js');
const Verbs = await import('../../src/verbs/index.ts');
const { LEVEL_ORDER, PAGE_SIZE } = await import('../../src/app/config.js');
const study = await import('../../src/app/study.js');

// The Verbs screen needs the host that main.js normally provides.
Verbs.init({ progress: () => store.state.verbs, save: store.save, addXp() {}, chipsHtml: () => '', rerender() {}, cheer() {}, buzz() {}, speakBtn: () => '' });

const NOW = Date.now();
const reset = (cards = {}, extra = {}) => { store.setState(store.migrate({ ...blankState(), cards, ...extra })); store.setSession(null); store.setRevealed(false); store.grammar.mode = 'learn'; env.reset(); };
beforeEach(() => reset());
const BAD = /undefined|NaN|\[object|null</;

const STATES = {
  'brand new learner': () => reset(),
  'mid-way learner': () => reset(Object.fromEntries(data.words.slice(0, 80).map((w, i) => [w.id, card({ box: i % 6, due: NOW + (i % 3 - 1) * 864e5, right: i, wrong: i % 4, miss: i % 7 === 0 })])), { xp: 340, streak: 5, best: 9, goalDay: store.today(), goalCount: 4, quiz: { right: 12, wrong: 3 } }),
  'everything mastered': () => reset(Object.fromEntries(data.words.map(w => [w.id, card({ box: 5, due: NOW + 14 * 864e5, right: 9 })])), { xp: 9999, streak: 40, best: 40 }),
  'cards for words that no longer exist': () => reset({ gone: card({ box: 2, due: NOW, wrong: 3 }) }),
};

for (const [name, setup] of Object.entries(STATES)) {
  test(`all six tabs render without broken text — ${name}`, () => {
    setup();
    for (const tab of ['learn', 'practice', 'words', 'grammar', 'guide', 'profile']) {
      render.showTab(tab);
      assert.ok(env.view.innerHTML.length > 50, `${tab} empty`);
      assert.ok(!BAD.test(env.view.innerHTML), `${tab}: ${env.view.innerHTML.match(BAD)}`);
    }
  });
}

test('grammar tab renders in every mode (Verbs included) and highlights the active button', () => {
  for (const mode of ['learn', 'quiz', 'verbs']) {
    store.grammar.mode = mode;
    render.showTab('grammar');
    assert.match(env.view.innerHTML, new RegExp(`onclick="setMode\\('${mode}'\\)"`));
    assert.ok(!BAD.test(env.view.innerHTML));
  }
});

test('learn: daily goal ring is capped and says when the goal is complete', () => {
  reset({}, { goalDay: store.today(), goalCount: 3 });
  render.showTab('learn'); assert.match(env.view.innerHTML, /3\/10/); assert.match(env.view.innerHTML, /Daily goal/);
  reset({}, { goalDay: store.today(), goalCount: 99 });
  render.showTab('learn'); assert.match(env.view.innerHTML, /10\/10/); assert.match(env.view.innerHTML, /Goal complete/); assert.match(env.view.innerHTML, /--p:100/);
  reset({}, { goalDay: store.today() - 1, goalCount: 99 });
  render.showTab('learn'); assert.match(env.view.innerHTML, /0\/10/, 'yesterday\'s count must not carry over');
});

test('learn: due count, practice button label, streak text', () => {
  reset({ [data.words[0].id]: card({ due: NOW - 1 }), [data.words[1].id]: card({ due: NOW - 1 }) }, { streak: 3 });
  render.showTab('learn');
  assert.match(env.view.innerHTML, /Practice · 2 due/); assert.match(env.view.innerHTML, /3-day streak/);
  reset(); render.showTab('learn');
  assert.match(env.view.innerHTML, /Answer a card to start a streak/); assert.doesNotMatch(env.view.innerHTML, /due<\/button>/);
});

test('learn: with an empty pool (verified-only, nothing approved) there is no word of the day and no crash', () => {
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: [] });
  reset({}, { verifiedOnly: true });
  render.showTab('learn');
  assert.doesNotMatch(env.view.innerHTML, /WORD OF THE DAY/); assert.match(env.view.innerHTML, /Showing verified content only/);
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
});

test('practice: front shows Urdu only; "Show answer" reveals meaning and Punjabi; buttons follow', () => {
  reset({ [data.words[0].id]: card({ due: NOW - 1 }) });
  render.showTab('practice');
  assert.match(env.view.innerHTML, /tap to reveal/); assert.doesNotMatch(env.view.innerHTML, /Got it/);
  assert.ok(!env.view.innerHTML.includes(`<h3 class="answer">${data.words[0].en}`));
  study.reveal();
  assert.ok(env.view.innerHTML.includes(`<h3 class="answer">${data.words[0].en}`));
  assert.match(env.view.innerHTML, /Got it/); assert.match(env.view.innerHTML, /Again/); assert.match(env.view.innerHTML, /Punjabi:/);
});

test('word bank: first page, count, "Show more", and paging to the end', () => {
  env.el('#search').value = ''; env.el('#posFilter').value = 'all'; env.el('#levelFilter').value = 'all';
  tabsMod.resetWordList();
  const html = () => env.el('#wordList').innerHTML;
  assert.equal((html().match(/class="card word"/g) || []).length, PAGE_SIZE);
  assert.match(html(), new RegExp(`${data.words.length} words`));
  assert.match(html(), new RegExp(`Show more \\(${data.words.length - PAGE_SIZE} left\\)`));
  while (/moreWords\(\)/.test(html())) tabsMod.moreWords();
  assert.equal((html().match(/class="card word"/g) || []).length, data.words.length);
});

test('word bank: search matches English, Urdu and Punjabi transliteration; filters combine; changing a filter goes back to page 1', () => {
  const w = data.words.find(x => x.pos === 'verb');
  const run = ({ q = '', pos = 'all', level = 'all' }) => { env.el('#search').value = q; env.el('#posFilter').value = pos; env.el('#levelFilter').value = level; tabsMod.resetWordList(); return env.el('#wordList').innerHTML; };
  for (const q of [w.en, w.en.toUpperCase(), w.urTr, w.paTr]) assert.match(run({ q }), /class="card word"/, q);
  assert.match(run({ q: 'zzzqqq' }), /0 words/);
  const verbs = run({ pos: 'verb' });
  assert.ok(!/pos-noun/.test(verbs.replace(/<option[\s\S]*?<\/option>/g, '')), 'a noun leaked into the verb filter');
  reset({ [data.words[0].id]: card({ box: 5 }) });
  assert.equal((run({ level: 'mastered' }).match(/class="card word"/g) || []).length, 1);
  assert.match(run({ level: 'new', pos: 'verb', q: w.en }), /class="card word"/);
  tabsMod.moreWords(); run({ q: '' }); // page back to 1 after a filter change
  assert.ok((env.el('#wordList').innerHTML.match(/class="card word"/g) || []).length <= PAGE_SIZE);
});

test('word bank: filter menus list every part of speech and every level', () => {
  render.showTab('words');
  for (const pos of store.posList) assert.ok(env.view.innerHTML.includes(`<option value="${pos}">`), pos);
  for (const l of LEVEL_ORDER) assert.ok(env.view.innerHTML.includes(`<option value="${l}">`), l);
});

test('toggleVerifiedOnly flips the setting, saves it, and resets the open session and questions', () => {
  store.setSession({ queue: [], total: 0, right: 0, wrong: 0 }); store.grammar.q = {}; store.grammar.m = {};
  tabsMod.toggleVerifiedOnly();
  assert.equal(store.state.verifiedOnly, true); assert.equal(store.session, null); assert.equal(store.grammar.q, null);
  assert.equal(JSON.parse(env.storage.learnurdu1).verifiedOnly, true);
  assert.match(env.view.innerHTML, /On: showing verified only/);
  tabsMod.toggleVerifiedOnly();
  assert.equal(store.state.verifiedOnly, false);
});

test('profile: shows how many items are approved, the review link, export and import', () => {
  render.showTab('profile');
  assert.match(env.view.innerHTML, new RegExp(`${data.approved.length} of ${data.words.length + data.sentences.length + Object.values(data.examples).flat().length} items`));
  assert.match(env.view.innerHTML, /review\.html/); assert.match(env.view.innerHTML, /exportBackup\(\)/); assert.match(env.view.innerHTML, /importBackup\(/);
});

test('showTab marks exactly the chosen nav button and puts streak and XP in the header', () => {
  const marks = [];
  document.querySelectorAll = () => ['learn', 'practice', 'words'].map(t => ({ dataset: { t }, classList: { toggle: (c, on) => marks.push([t, on]) } }));
  reset({}, { xp: 77, streak: 2 });
  render.showTab('practice');
  assert.deepEqual(marks.filter(([, on]) => on).map(([t]) => t), ['practice']);
  assert.match(env.el('#stats').innerHTML, /77/); assert.match(env.el('#stats').innerHTML, /2/);
});
