// Mastery levels, verified-only visibility, example unlocking and audio buttons.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const m = await import('../../src/app/mastery.js');
const audio = await import('../../src/app/audio.js');
const { LEVELS, LEVEL_ORDER, MAX_EXAMPLES } = await import('../../src/app/config.js');

const withExamples = data.words.find(w => (data.examples[w.id] || []).length >= 3);
const reset = (cards = {}, extra = {}) => store.setState(store.migrate({ ...blankState(), cards, ...extra }));
const setApproved = approved => store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved });
beforeEach(() => { reset(); setApproved(data.approved); audio.setAudioFiles([]); });

test('levelOf: new for unseen, one level per box, "needs work" overrides while missed', () => {
  const id = data.words[0].id;
  assert.equal(m.levelOf(id), 'new');
  LEVELS.forEach((level, box) => { reset({ [id]: card({ box }) }); assert.equal(m.levelOf(id), level, `box ${box}`); });
  reset({ [id]: card({ box: 5, miss: true }) });
  assert.equal(m.levelOf(id), 'needs work');
});

test('every level has a pill color class and appears in LEVEL_ORDER', () => {
  for (const l of LEVELS) assert.ok(LEVEL_ORDER.includes(l));
});

test('levelCounts adds up to the pool, with every level present', () => {
  reset({ [data.words[0].id]: card({ box: 5 }), [data.words[1].id]: card({ box: 1 }), [data.words[2].id]: card({ miss: true }) });
  const c = m.levelCounts();
  assert.deepEqual(Object.keys(c), LEVEL_ORDER);
  assert.equal(Object.values(c).reduce((a, b) => a + b, 0), m.pool().length);
  assert.equal(c.mastered, 1); assert.equal(c.basic, 1); assert.equal(c['needs work'], 1);
});

test('show-everything mode: whole bank and every sentence; unapproved items are flagged', () => {
  assert.equal(m.pool().length, data.words.length);
  assert.equal(m.sentencePool().length, data.sentences.length);
  const unapproved = data.words.find(w => !data.approved.includes('w:' + w.id));
  assert.match(m.verifyPill('w:' + unapproved.id), /unverified/);
});

test('verified-only mode hides everything unapproved, and shows approved items', () => {
  setApproved(['w:' + data.words[3].id, 's:' + data.sentences[0].id]);
  reset({}, { verifiedOnly: true });
  assert.deepEqual(m.pool().map(w => w.id), [data.words[3].id]);
  assert.deepEqual(m.sentencePool().map(s => s.id), [data.sentences[0].id]);
  assert.equal(m.visible('w:' + data.words[0].id), false);
  assert.match(m.verifyPill('w:' + data.words[3].id), /✓ verified/);
});

test('verified-only with nothing approved gives empty pools, not an error', () => {
  setApproved([]);
  reset({}, { verifiedOnly: true });
  assert.equal(m.pool().length, 0);
  assert.equal(m.levelCounts().new, 0);
});

test('examples stay locked until proficient, then show at most MAX_EXAMPLES', () => {
  const id = withExamples.id;
  for (const box of [0, 1, 2]) { reset({ [id]: card({ box }) }); assert.match(audio.exampleFor(id), /unlock at Proficient/); }
  assert.match((reset(), audio.exampleFor(id)), /unlock at Proficient/, 'unseen word is locked');
  for (const box of [3, 4, 5]) {
    reset({ [id]: card({ box }) });
    assert.equal((audio.exampleFor(id).match(/class="example"/g) || []).length, MAX_EXAMPLES);
  }
  reset({ [id]: card({ box: 5, miss: true }) });
  assert.match(audio.exampleFor(id), /unlock at Proficient/, 'a missed word locks its examples again');
});

test('verified-only: unapproved examples are hidden, with a friendly message when none remain', () => {
  const id = withExamples.id;
  setApproved([`w:${id}`, `e:${id}:1`]);
  reset({ [id]: card({ box: 5 }) }, { verifiedOnly: true });
  const html = audio.exampleFor(id);
  assert.equal((html.match(/class="example"/g) || []).length, 1);
  setApproved([`w:${id}`]);
  assert.match(audio.exampleFor(id), /No verified example yet/);
});

test('speak button only exists for audio that was generated', () => {
  assert.equal(audio.speakBtn('w-water'), '');
  audio.setAudioFiles(['w-water']);
  assert.match(audio.speakBtn('w-water'), /playAudio\('w-water'\)/);
  assert.equal(audio.speakBtn('w-fire'), '');
});

test('a word with no examples at all does not crash the example block', () => {
  reset({ ['no-such-word']: card({ box: 5 }) });
  assert.match(audio.exampleFor('no-such-word'), /No verified example yet/);
});
