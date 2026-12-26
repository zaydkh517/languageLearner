// Acceptance: the Grammar tab (meaning quiz, question quiz, verb challenge) and the Guide tab.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, chromeAvailable } from '../helpers/browser.mjs';
import { data } from '../helpers/env.mjs';

const skip = !chromeAvailable && 'Chrome not found (set CHROME_PATH)';
let b;
before(async () => { if (!skip) b = await launch(); });
after(async () => { if (b) try { assert.deepEqual(b.problems, [], 'browser errors (including CSP violations)'); } finally { await b.close(); } });
const xp = async () => (await b.state()).xp;

test('GRAMMAR: Meaning quiz — pick the right answer and get +5 XP plus the word-by-word breakdown', { skip }, async () => {
  await b.fresh(); await b.tab('grammar');
  assert.equal(await b.count('#view button.btn[onclick^="answerMeaning"]'), 4);
  await b.run(`answerMeaning(__app.store.grammar.m.correct)`);
  const t = await b.text();
  assert.match(t, /Correct! \+5 XP/); assert.equal(await xp(), 5);
  assert.ok(await b.count('#view .chip') >= 2, 'every word is shown with its job');
  assert.match(t, /statement|question|command/i);
  assert.equal(await b.count('#view button[onclick^="answerMeaning"]:not([disabled])'), 0, 'options lock after answering');
});

test('GRAMMAR: a wrong answer says so, gives no XP, and Next brings a new question', { skip }, async () => {
  await b.fresh(); await b.tab('grammar');
  const first = await b.run(`__app.store.grammar.m.s.id`);
  await b.run(`answerMeaning(__app.store.grammar.m.options.findIndex((_, i) => i !== __app.store.grammar.m.correct))`);
  assert.match(await b.text(), /Not quite/i); assert.equal(await xp(), 0);
  assert.equal((await b.state()).quiz.wrong, 1);
  await b.click('Next');
  await b.until(`document.querySelectorAll('#view button[onclick^="answerMeaning"]').length === 4`);
  assert.match(await b.text(), /Pick the meaning/i); assert.ok(first);
});

test('GRAMMAR: tapping a word chip after answering explains that word', { skip }, async () => {
  await b.fresh(); await b.tab('grammar');
  await b.run(`answerMeaning(__app.store.grammar.m.correct)`);
  await b.run(`document.querySelector('#view .chip').click()`);
  assert.match(await b.text(), /=/);
  assert.equal(await b.count('#view .chip.sel'), 1);
});

test('GRAMMAR: switching to Punjabi shows Punjabi script and a draft warning', { skip }, async () => {
  await b.fresh(); await b.tab('grammar'); await b.click('Punjabi');
  await b.run(`answerMeaning(__app.store.grammar.m.correct)`);
  assert.match(await b.text(), /draft until family checks it/i);
});

test('GRAMMAR: Question quiz — 30 questions in a row, every one answerable, score tracked and saved', { skip }, async () => {
  await b.fresh(); await b.tab('grammar'); await b.click('Quiz', '#view');
  let right = 0;
  for (let i = 0; i < 30; i++) {
    const n = await b.count('#view button[onclick^="answerQuiz"]');
    assert.ok(n >= 2 && n <= 4, `question ${i}: ${n} options`);
    const ok = i % 3 !== 0;
    await b.run(ok ? `answerQuiz(__app.store.grammar.q.options.indexOf(__app.store.grammar.q.correct))` : `answerQuiz(__app.store.grammar.q.options.findIndex(o => o !== __app.store.grammar.q.correct))`);
    if (ok) right++;
    await b.click('Next');
  }
  const s = await b.state();
  assert.equal(s.quiz.right, right); assert.equal(s.quiz.wrong, 30 - right); assert.equal(s.xp, right * 5);
  assert.match(await b.text(), new RegExp(`${right} right · ${30 - right} wrong`));
});

test('GRAMMAR: the question mark never gives the answer away before answering', { skip }, async () => {
  await b.fresh(); await b.tab('grammar'); await b.click('Quiz', '#view');
  for (let i = 0; i < 40; i++) {
    const shown = await b.run(`[...document.querySelectorAll('#view button[onclick^="answerQuiz"]')].map(e => e.innerText).join(' ')`);
    assert.ok(!/[?؟]/.test(shown), shown);
    await b.run(`answerQuiz(0)`); await b.click('Next');
  }
});

test('GRAMMAR: Verb challenge — loads, accepts answers in all three modes, and remembers progress after reload', { skip }, async () => {
  await b.fresh(); await b.tab('grammar'); await b.click('Verbs', '#view');
  await b.until(`document.querySelectorAll('#view button[onclick^="Verbs.answer"]').length >= 3`, 8000, 'verb question');
  for (const m of ['scenario', 'identify', 'target']) {
    await b.run(`Verbs.setMode('${m}')`);
    for (let i = 0; i < 5; i++) {
      await b.until(`document.querySelectorAll('#view button[onclick^="Verbs.answer"]').length >= 3`);
      await b.run('Verbs.answer(0)'); await b.run('Verbs.next()');
    }
  }
  const before = (await b.state()).verbs;
  assert.equal(Object.values(before.modes).reduce((n, m) => n + m.right + m.wrong, 0), 15);
  await b.reload();
  assert.deepEqual((await b.state()).verbs, before);
});

test('GRAMMAR: switching between Meaning, Quiz and Verbs always lands on a working screen', { skip }, async () => {
  await b.fresh(); await b.tab('grammar');
  for (const m of ['Quiz', 'Verbs', 'Meaning', 'Verbs', 'Quiz']) { await b.click(m, '#view'); await b.until(`document.querySelector('#view button.btn')`); assert.ok((await b.text()).length > 40); }
});

// ---------- Guide ----------

test('GUIDE: lists every rule topic; opening one shows its sections; "All" goes back', { skip }, async () => {
  await b.fresh(); await b.tab('guide');
  assert.equal(await b.count('#view .card[onclick]'), data.guide.topics.length);
  const topic = data.guide.topics[0];
  await b.click(topic.title.split(' ')[0], '#view');
  assert.equal(await b.count('#view details'), topic.sections.length);
  assert.equal(await b.count('#view details[open]'), 1, 'only the first section starts open');
  await b.click('All', '#view .picks');
  assert.equal(await b.count('#view .card[onclick]'), data.guide.topics.length);
});

test('GUIDE: Phrases — all places, filter by place, search in English/Urdu/Punjabi, empty search says so', { skip }, async () => {
  await b.fresh(); await b.tab('guide'); await b.click('Phrases', '#view');
  const total = data.guide.places.reduce((n, p) => n + p.phrases.length, 0);
  assert.equal(await b.count('#guide-list .example'), total);
  const place = data.guide.places[1];
  await b.click(place.title, '#view .picks');
  assert.equal(await b.count('#guide-list .example'), place.phrases.length);
  await b.click('All', '#view .picks');
  const ph = data.guide.places[0].phrases[0];
  for (const needle of [ph.en.slice(0, 6), ph.urTr.slice(0, 5), ph.ur.slice(0, 3), ph.paTr.slice(0, 5)]) {
    await b.run(`(() => { const i = document.querySelector('#guide-search'); i.value = ${JSON.stringify(needle)}; i.dispatchEvent(new Event('input')); })()`);
    assert.ok(await b.count('#guide-list .example') >= 1, `no result for ${needle}`);
  }
  await b.run(`(() => { const i = document.querySelector('#guide-search'); i.value = 'zzzzqq'; i.dispatchEvent(new Event('input')); })()`);
  assert.match(await b.text('#guide-list'), /No phrases match/);
});

test('GUIDE: phrases with audio show a play button that plays without errors', { skip }, async () => {
  await b.fresh(); await b.tab('guide'); await b.click('Phrases', '#view');
  assert.ok(await b.count('#guide-list .speak') > 0, 'no audio buttons at all');
  await b.run(`document.querySelector('#guide-list .speak').click()`);
  await new Promise(r => setTimeout(r, 500));
});

test('GUIDE: nothing in the Guide can change progress (read-only)', { skip }, async () => {
  await b.fresh(); await b.tab('guide');
  const before = await b.run(`localStorage.getItem('learnurdu1')`);
  await b.click('Phrases', '#view'); await b.tab('guide');
  assert.equal(await b.run(`localStorage.getItem('learnurdu1')`), before);
});
