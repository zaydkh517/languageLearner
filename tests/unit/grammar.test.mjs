// Grammar tab: the meaning quiz and the question quiz, driven through the real views.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const g = await import('../../src/app/grammar.js');
const audio = await import('../../src/app/audio.js');
const grammar = store.grammar;
const reset = () => { store.setState(store.migrate(blankState())); grammar.mode = 'quiz'; grammar.lang = 'ur'; grammar.q = null; grammar.m = null; grammar.token = null; env.reset(); };
beforeEach(reset);

const buttons = html => [...html.matchAll(/<button class="btn[^"]*"[^>]*onclick="answer(?:Quiz|Meaning)\((\d+)\)"[^>]*>([\s\S]*?)<\/button>/g)].map(m => m[2]);
const QUESTION_MARKS = /[?؟]/;

for (const lang of ['ur', 'pa']) {
  test(`quiz (${lang}): 3000 questions are well formed, the answer is among the options, and options are unique`, () => {
    grammar.lang = lang;
    const kinds = new Set();
    for (let i = 0; i < 3000; i++) {
      grammar.q = null;
      const html = g.quizView();
      const q = grammar.q;
      kinds.add(q.kind);
      assert.ok(q.options.length >= 2 && q.options.length <= 4, `${q.kind}: ${q.options.length} options`);
      assert.equal(new Set(q.options).size, q.options.length, `${q.kind}: duplicate options`);
      assert.ok(q.options.includes(q.correct), `${q.kind}: correct answer missing`);
      assert.ok(q.why && q.prompt, `${q.kind}: no explanation or prompt`);
      assert.ok(q.target === -1 || (q.target >= 0 && q.target < q.s[lang].tokens.length));
      assert.ok(!/undefined|NaN|\[object/.test(html), `${q.kind}: bad text in view`);
      // Question marks would give the answer away, so no option button may contain one before answering.
      for (const label of buttons(html)) assert.ok(!QUESTION_MARKS.test(label), `${q.kind}: "${label}" leaks a question mark`);
    }
    assert.ok(kinds.size >= 7, `only ${[...kinds]} appeared`);
  });
}

test('quiz: right answer = +5 XP and a point; wrong = a miss and no XP; second tap is ignored', () => {
  g.quizView();
  const q = grammar.q;
  g.answerQuiz(q.options.indexOf(q.correct));
  assert.deepEqual([store.state.quiz.right, store.state.quiz.wrong, store.state.xp], [1, 0, 5]);
  g.answerQuiz(q.options.findIndex(o => o !== q.correct));
  assert.deepEqual([store.state.quiz.right, store.state.quiz.wrong, store.state.xp], [1, 0, 5], 'double answer counted');
  assert.match(env.view.innerHTML, /Correct! \+5 XP/);

  grammar.q = null; g.quizView();
  const q2 = grammar.q;
  g.answerQuiz(q2.options.findIndex(o => o !== q2.correct));
  assert.deepEqual([store.state.quiz.right, store.state.quiz.wrong, store.state.xp], [1, 1, 5]);
  assert.match(env.view.innerHTML, /Not quite/);
  assert.equal(JSON.parse(env.storage.learnurdu1).quiz.wrong, 1, 'saved');
});

test('quiz: after answering, the explanation and the sentence are revealed; Next draws a new question', () => {
  g.quizView(); const first = grammar.q;
  g.answerQuiz(0);
  assert.match(env.view.innerHTML, new RegExp(first.s.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  g.nextQuiz();
  assert.notEqual(grammar.q, first);
});

test('quiz: with no approved sentences it says so instead of crashing', () => {
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: [] });
  store.state.verifiedOnly = true;
  assert.match(g.quizView(), /No verified sentences yet/);
  assert.match(g.meaningView(), /at least 2 verified sentences/);
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
});

test('quiz: verified-only mode only ever asks about approved sentences', () => {
  const ok = data.sentences.slice(0, 6).map(s => s.id);
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: ok.map(i => 's:' + i) });
  store.state.verifiedOnly = true;
  for (let i = 0; i < 300; i++) { grammar.q = null; g.quizView(); assert.ok(ok.includes(grammar.q.s.id)); }
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
});

// ---------- meaning quiz ----------

test('meaning quiz: 4 different options, one correct, in both directions and both languages', () => {
  const directions = new Set();
  for (const lang of ['ur', 'pa']) {
    grammar.lang = lang;
    for (let i = 0; i < 400; i++) {
      grammar.m = null;
      const html = g.meaningView(); const m = grammar.m;
      directions.add(m.toEnglish);
      assert.equal(m.options.length, 4);
      assert.equal(new Set(m.options.map(o => o.id)).size, 4);
      assert.equal(m.options[m.correct].id, m.s.id);
      assert.equal(new Set(m.options.map(o => o.en)).size, 4, 'two options with the same English');
      assert.ok(!/undefined|NaN|\[object/.test(html));
    }
  }
  assert.deepEqual([...directions].sort(), [false, true]);
});

test('meaning quiz: scoring, one answer only, and per-word breakdown after answering', () => {
  grammar.mode = 'learn';
  g.meaningView();
  const m = grammar.m;
  g.answerMeaning(m.correct); g.answerMeaning(m.correct);
  assert.equal(store.state.quiz.right, 1); assert.equal(store.state.xp, 5);
  const chips = (env.view.innerHTML.match(/class="chip /g) || []).length;
  assert.equal(chips, m.s.ur.tokens.length, 'every word shows its job');
  g.pickToken(0);
  assert.match(env.view.innerHTML, /Tap a word|<b>/);
  grammar.m = null; g.meaningView();
  const m2 = grammar.m; g.answerMeaning(m2.options.findIndex((_, i) => i !== m2.correct));
  assert.equal(store.state.quiz.wrong, 1); assert.equal(store.state.xp, 5);
});

test('meaning quiz: Punjabi shows the draft warning until family approves the sentence', () => {
  grammar.mode = 'learn'; grammar.lang = 'pa';
  g.meaningView(); g.answerMeaning(grammar.m.correct);
  assert.match(env.view.innerHTML, /Punjabi is a draft/);
});

test('sentence audio and word audio buttons are Urdu only', () => {
  audio.setAudioFiles([`s-${data.sentences[0].id}`]);
  grammar.mode = 'learn';
  grammar.lang = 'pa'; grammar.m = { s: data.sentences[0], toEnglish: true, options: data.sentences.slice(0, 4), correct: 0, answer: null };
  assert.ok(!/playAudio/.test(g.meaningView()));
  grammar.lang = 'ur';
  assert.match(g.meaningView(), /playAudio\('s-/);
  audio.setAudioFiles([]);
});

test('mode and language switches throw away the current question', () => {
  g.quizView(); const first = grammar.q;
  g.setLang('pa'); // the tab redraws with a NEW question in the new language
  assert.notEqual(grammar.q, first); assert.equal(grammar.lang, 'pa');
  g.setMode('learn');
  assert.equal(grammar.q, null); assert.equal(grammar.mode, 'learn');
});

test('chips: tappable only when asked, each shows its part of speech, text is rtl', () => {
  const tokens = data.sentences[0].ur.tokens;
  const plain = g.chipsHtml(tokens, { showPos: false });
  assert.ok(!/onclick/.test(plain) && !/posname/.test(plain));
  const rich = g.chipsHtml(tokens, { onPick: true, selected: 1 });
  assert.equal((rich.match(/pickToken\(/g) || []).length, tokens.length);
  assert.equal((rich.match(/class="chip [^"]* sel"/g) || []).length, 1);
  assert.match(rich, /dir="rtl"/);
});
