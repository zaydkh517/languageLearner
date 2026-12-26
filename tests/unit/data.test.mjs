// Content integrity: the JSON files the app trusts and writes straight into the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { data, readJson } from '../helpers/env.mjs';

const POS = ['noun', 'pronoun', 'verb', 'adjective', 'adverb', 'postposition', 'conjunction', 'question', 'auxiliary', 'particle', 'interjection', 'number'];
const verbs = readJson('public/data/verbs/verbs.json'), forms = readJson('public/data/verbs/forms.json'), patterns = readJson('public/data/verbs/patterns.json'), scenarios = readJson('public/data/verbs/scenarios.json');
const audio = readJson('public/audio/index.json');
const { words, sentences, examples, guide, approved } = data;
const wordIds = new Set(words.map(w => w.id));

// The app puts these straight into innerHTML, so they must never contain markup characters.
const strings = function* (o, path = '') {
  if (typeof o === 'string') yield [path, o];
  else if (Array.isArray(o)) for (const [i, x] of o.entries()) yield* strings(x, `${path}[${i}]`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) yield* strings(v, `${path}.${k}`);
};

test('words, examples, sentences and verb data contain no HTML characters (they are not escaped on screen)', () => {
  const bad = [];
  for (const [name, d] of Object.entries({ words, examples, sentences, verbs, forms, patterns, scenarios }))
    for (const [p, s] of strings(d)) if (/[<>&]/.test(s)) bad.push(`${name}${p}: ${s}`);
  assert.deepEqual(bad.slice(0, 5), []);
});

test('no field has stray leading or trailing whitespace or is empty', () => {
  const bad = [];
  for (const [name, d] of Object.entries({ words, examples, sentences, guide })) for (const [p, s] of strings(d)) if (s !== s.trim() || s === '') bad.push(`${name}${p}: "${s}"`);
  assert.deepEqual(bad.slice(0, 5), []);
});

test('words: unique ids, all fields, valid part of speech, ids safe to put in an HTML attribute', () => {
  assert.equal(wordIds.size, words.length);
  for (const w of words) {
    assert.match(w.id, /^[A-Za-z0-9_-]+$/, w.id);
    for (const f of ['id', 'en', 'pos', 'ur', 'urTr', 'pa', 'paTr']) assert.ok(w[f], `${w.id}.${f}`);
    assert.ok(POS.includes(w.pos), `${w.id}: ${w.pos}`);
    assert.deepEqual(Object.keys(w).filter(k => !['id', 'en', 'pos', 'ur', 'urTr', 'pa', 'paTr', 'note'].includes(k)), [], w.id);
  }
});

test('urdu and punjabi scripts are Arabic-script text (catches pasted Latin/Devanagari)', () => {
  const arabic = /^[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF\u200C\u200D\s،؟۔.!?'-]+$/;
  const bad = [];
  for (const w of words) for (const f of ['ur', 'pa']) if (!arabic.test(w[f])) bad.push(`${w.id}.${f}: ${w[f]}`);
  for (const [id, list] of Object.entries(examples)) list.forEach((e, n) => ['ur', 'pa'].forEach(f => { if (!arabic.test(e[f])) bad.push(`${id}:${n}.${f}: ${e[f]}`); }));
  assert.deepEqual(bad.slice(0, 5), []);
});

test('examples: every word has at least one; no orphans; exactly the five fields; no duplicates per word', () => {
  for (const w of words) assert.ok((examples[w.id] || []).length >= 1, `${w.id} has no example`);
  for (const [id, list] of Object.entries(examples)) {
    assert.ok(wordIds.has(id), `examples for unknown word ${id}`);
    assert.equal(new Set(list.map(e => e.en)).size, list.length, `${id}: duplicate example`);
    for (const e of list) { assert.deepEqual(Object.keys(e).sort(), ['en', 'pa', 'paTr', 'ur', 'urTr']); }
  }
});

test('sentences: unique ids, valid type, tokens rebuild the text, every token has a valid part of speech', () => {
  assert.equal(new Set(sentences.map(s => s.id)).size, sentences.length);
  for (const s of sentences) {
    assert.ok(['statement', 'question', 'command'].includes(s.type), s.id);
    for (const f of ['en', 'tense', 'typeWhy', 'tenseWhy']) assert.ok(s[f], `${s.id}.${f}`);
    for (const lang of ['ur', 'pa']) {
      const { text, tr, tokens } = s[lang];
      assert.ok(text && tr && tokens.length, `${s.id}.${lang}`);
      assert.equal(tokens.map(t => t[0]).join(' ').replace(/؟$/, ''), text.replace(/؟$/, ''), `${s.id}.${lang} tokens do not rebuild the text`);
      for (const t of tokens) { assert.ok([4, 5].includes(t.length), `${s.id}: token shape`); assert.ok(POS.includes(t[2]), `${s.id}: ${t[2]}`); assert.ok(t[0] && t[1] && t[3]); }
    }
  }
});

test('every sentence has a "type" signal the learner can learn from, and the three types all occur', () => {
  assert.deepEqual([...new Set(sentences.map(s => s.type))].sort(), ['command', 'question', 'statement']);
});

test('the quiz has enough material: 4+ sentences of each type, 4+ tenses', () => {
  for (const t of ['statement', 'question', 'command']) assert.ok(sentences.filter(s => s.type === t).length >= 4, t);
  assert.ok(new Set(sentences.map(s => s.tense)).size >= 4);
});

test('verified.json: sorted-unique keys that all point at real items', () => {
  const valid = new Set([...words.map(w => 'w:' + w.id), ...sentences.map(s => 's:' + s.id),
    ...Object.entries(examples).flatMap(([id, l]) => l.map((_, n) => `e:${id}:${n}`)), ...forms.map(f => `v:${f.verb}|${f.pattern}|${f.subject}`)]);
  assert.equal(new Set(approved).size, approved.length, 'duplicate approvals');
  assert.deepEqual(approved.filter(k => !valid.has(k)), []);
});

test('guide: ids unique and URL/filename safe; every phrase and example has all five fields', () => {
  const items = [...guide.topics.flatMap(t => t.sections.flatMap(s => s.ex || [])), ...guide.places.flatMap(p => p.phrases)];
  const ids = items.map(i => i.id);
  assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every(i => /^[a-z0-9]+$/.test(i)));
  for (const i of items) for (const f of ['en', 'ur', 'urTr', 'pa', 'paTr']) assert.ok(i[f]?.trim(), `${i.id}.${f}`);
  assert.equal(new Set(guide.topics.map(t => t.id)).size, guide.topics.length);
  for (const t of guide.topics) for (const s of t.sections) if (s.table) for (const r of s.table.rows) assert.equal(r.length, s.table.head.length, `${t.id}: ragged table row`);
});

test('verb challenge data is consistent: every form points at a real verb, pattern and subject', () => {
  const v = new Set(verbs.map(x => x.id)), p = new Set(patterns.map(x => x.id));
  for (const f of forms) { assert.ok(v.has(f.verb) && p.has(f.pattern), `${f.verb}|${f.pattern}`); assert.ok(f.tokens.length && f.tokens.every(t => t[0] && t[1])); }
  assert.equal(new Set(forms.map(f => `${f.verb}|${f.pattern}|${f.subject}`)).size, forms.length, 'duplicate form');
});

test('audio: every listed name has a file, and every name belongs to a real item', () => {
  const files = new Set(readdirSync(new URL('../../public/audio/ur/', import.meta.url)));
  const missing = audio.filter(n => !files.has(n + '.mp3'));
  assert.deepEqual(missing.slice(0, 5), [], 'listed in index.json but no mp3');
  const guideIds = new Set([...guide.topics.flatMap(t => t.sections.flatMap(s => s.ex || [])).map(e => 'g-' + e.id), ...guide.places.flatMap(p => p.phrases).map(p => 'p-' + p.id)]);
  const verbForms = new Set(forms.map(f => `v-${f.verb}-${f.pattern}-${f.subject}`));
  const known = n => n.startsWith('v-') ? verbForms.has(n) : n.startsWith('w-') ? wordIds.has(n.slice(2))
    : n.startsWith('e-') ? (m => m && examples[m[1]]?.[+m[2]])(n.match(/^e-(.+)-(\d+)$/))
    : n.startsWith('s-') ? sentences.some(s => 's-' + s.id === n) : guideIds.has(n);
  assert.deepEqual(audio.filter(n => !known(n)).slice(0, 5), [], 'orphaned audio (item renamed or removed)');
  assert.equal(new Set(audio).size, audio.length);
});

test('no mp3 is sitting in audio/ur without being listed (it would never play)', () => {
  const listed = new Set(audio);
  const stray = readdirSync(new URL('../../public/audio/ur/', import.meta.url)).filter(f => f.endsWith('.mp3') && !listed.has(f.slice(0, -4)));
  assert.deepEqual(stray.slice(0, 5), []);
});
