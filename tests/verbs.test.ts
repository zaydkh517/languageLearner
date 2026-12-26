// Run: npm run test:verbs. Checks the question generator against the real data files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEVEL_ORDER, Pool, makeQuestion, textOf } from '../src/verbs/generator.ts';
import { masteryOf, record, sanitize, emptyProgress } from '../src/verbs/progress.ts';
import type { Mode, VerbData } from '../src/verbs/types.ts';

const read = (n: string) => JSON.parse(readFileSync(new URL(`../public/data/verbs/${n}.json`, import.meta.url), 'utf8'));
const pool = new Pool({ verbs: read('verbs'), patterns: read('patterns'), forms: read('forms'), scenarios: read('scenarios') } as VerbData);

// Small seeded random generator so a failure can be reproduced.
function seeded(seed: number) { return () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; }

const MODES: Mode[] = ['scenario', 'identify', 'target'];

test('every question is well formed, at every level and mode', () => {
  const rng = seeded(7);
  const correctSlots = new Set<number>();
  for (const level of LEVEL_ORDER) for (const mode of MODES) for (const sub of ['meaning', 'grammar'] as const) {
    const allowed = new Set(pool.enabled(level).map(p => p.id));
    for (let i = 0; i < 150; i++) {
      const q = makeQuestion(pool, { mode, sub, level, rng })!;
      assert.ok(q, `no question for ${level}/${mode}`);
      assert.ok(q.options.length >= 3 && q.options.length <= 4);
      assert.equal(new Set(q.options.map(o => o.label)).size, q.options.length, 'duplicate option labels');
      assert.ok(allowed.has(q.pattern), 'pattern not unlocked at this level');
      for (const o of q.options) assert.ok(allowed.has(o.pattern), 'distractor pattern not unlocked');
      assert.equal(q.options[q.correct].pattern, q.pattern);
      if (mode !== 'identify') assert.equal(q.options[q.correct].label, textOf(q.tokens).ur);
      if (mode === 'scenario') for (const o of q.options) assert.equal(o.subject, q.subject, 'mode A keeps the subject');
      if (['imperative', 'negative_imperative'].includes(q.pattern)) assert.ok(['tum', 'aap'].includes(q.subject));
      correctSlots.add(q.correct);
    }
  }
  assert.ok(correctSlots.size >= 3, 'right answer should not always sit in the same place');
});

test('every form is a hand-written entry with matching script and roman tokens', () => {
  assert.ok(pool.data.forms.length > 500);
  for (const f of pool.data.forms) for (const t of f.tokens) assert.ok(t[0] && t[1] && t[2] && t[3], `${f.verb}|${f.pattern}|${f.subject}`);
});

test('progress: mastery is per pattern, and mistakes are remembered', () => {
  const p = emptyProgress();
  const q = makeQuestion(pool, { mode: 'scenario', sub: 'meaning', level: 'beginner', rng: seeded(3) })!;
  const wrong = q.options.findIndex((_, i) => i !== q.correct);
  record(p, q, wrong);
  assert.equal(Object.values(p.confusions)[0], 1);
  for (let i = 0; i < 10; i++) record(p, q, q.correct);
  assert.equal(masteryOf(p.patterns[q.pattern]), 'mastered');
  assert.equal(masteryOf(p.patterns['no_such_pattern']), 'new');
});

test('sanitize drops junk from an imported backup', () => {
  const p = sanitize({ level: 'wizard', patterns: { '<img>': { right: 5 }, future: { right: '3', wrong: -4, recent: '1x10' } }, confusions: { 'a>b': 'x' } });
  assert.equal(p.level, 'beginner');
  assert.deepEqual(Object.keys(p.patterns), ['future']);
  assert.deepEqual(p.patterns.future, { right: 3, wrong: 0, recent: '110' });
});
