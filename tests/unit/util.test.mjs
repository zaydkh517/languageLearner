// Small helpers: HTML escaping, pills, random picks, wait formatting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../helpers/env.mjs';

installDom();
const u = await import('../../src/app/util.js');
const { formatWait } = await import('../../src/app/effects.js');
const { MIN, DAY } = await import('../../src/app/config.js');

test('esc escapes all five HTML-significant characters and non-strings', () => {
  assert.equal(u.esc(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(u.esc(5), '5'); assert.equal(u.esc(null), 'null');
  assert.equal(u.esc('سلام'), 'سلام');
});

test('slug and pills build class names from their input', () => {
  assert.equal(u.slug('needs work'), 'needs-work');
  assert.match(u.levelPill('needs work'), /lvl-needs-work/);
  assert.match(u.posPill('noun'), /pos-noun">noun</);
  assert.match(u.typePill('question'), /type-question/);
});

test('shuffle keeps every item exactly once and does not change the input', () => {
  const a = [...Array(50).keys()], copy = [...a];
  const s = u.shuffle(a);
  assert.deepEqual([...s].sort((x, y) => x - y), copy);
  assert.deepEqual(a, copy);
});

test('shuffle really is random-ish: 50 shuffles are not all the same order', () => {
  const orders = new Set(Array.from({ length: 50 }, () => u.shuffle([1, 2, 3, 4, 5]).join()));
  assert.ok(orders.size > 10);
});

test('pick always returns a member; picking from one item returns it', () => {
  for (let i = 0; i < 100; i++) assert.ok([1, 2, 3].includes(u.pick([1, 2, 3])));
  assert.equal(u.pick(['only']), 'only');
});

test('formatWait: minutes, hours, days, with sensible boundaries', () => {
  assert.equal(formatWait(0), '1 min');
  assert.equal(formatWait(30e3), '1 min');
  assert.equal(formatWait(10 * MIN), '10 min');
  assert.equal(formatWait(59 * MIN), '59 min');
  assert.equal(formatWait(60 * MIN), '1 hours');
  assert.equal(formatWait(5 * 60 * MIN), '5 hours');
  assert.equal(formatWait(2 * DAY - 1), '48 hours');
  assert.equal(formatWait(2 * DAY), '2 days');
  assert.equal(formatWait(14 * DAY), '14 days');
});
