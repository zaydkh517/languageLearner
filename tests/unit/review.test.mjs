// Family review page (public/js/review.js, a plain script): queue building, answering, resuming, sending.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { data, readJson, readText } from '../helpers/env.mjs';

const forms = readJson('public/data/verbs/forms.json');
const code = readText('public/js/review.js');
const KEY = 'learnurdu_review1';

// Boots the page script in a sandbox. Returns helpers to read its variables and press its buttons.
async function page({ search = '', storage = {}, approved = data.approved } = {}) {
  const els = {}, el = s => (els[s] ??= { innerHTML: '', textContent: '', value: '', hidden: false, focus() {} });
  const sent = { copied: [], shared: [] };
  const files = { words: data.words, examples: data.examples, sentences: data.sentences, verified: { approved },
    'verbs/verbs': readJson('public/data/verbs/verbs.json'), 'verbs/patterns': readJson('public/data/verbs/patterns.json'), 'verbs/forms': forms };
  const ctx = vm.createContext({
    document: { querySelector: el }, URLSearchParams, JSON, Date, Promise, Set, Object, Array,
    location: { search },
    localStorage: { getItem: k => storage[k] ?? null, setItem: (k, v) => { storage[k] = String(v); } },
    navigator: { clipboard: { writeText: async t => { sent.copied.push(t); } }, share: async o => { sent.shared.push(o); } },
    fetch: async url => ({ json: async () => files[url.replace(/^data\/|\.json$/g, '')] }),
  });
  vm.runInContext(code, ctx);
  const get = expr => vm.runInContext(expr, ctx);
  for (let i = 0; i < 50 && !get('items.length'); i++) await new Promise(r => setImmediate(r));
  return { get, el, els, storage, sent, ctx, call: expr => vm.runInContext(expr, ctx), view: () => els['#view'].innerHTML };
}

const unapproved = list => list.filter(k => !data.approved.includes(k));
const allKeys = () => [
  ...data.words.flatMap(w => ['w:' + w.id, ...(data.examples[w.id] || []).map((_, n) => `e:${w.id}:${n}`)]),
  ...data.sentences.map(s => 's:' + s.id), ...forms.map(f => `v:${f.verb}|${f.pattern}|${f.subject}`)];

test('queues every unapproved word, example, sentence and verb form exactly once', async () => {
  const p = await page();
  const keys = p.get('items.map(i => i.key)');
  assert.equal(new Set(keys).size, keys.length, 'duplicate item');
  assert.deepEqual([...keys].sort(), unapproved(allKeys()).sort());
});

test('a word comes before its own examples', async () => {
  const p = await page(); const keys = p.get('items.map(i => i.key)');
  const w = data.words.find(x => keys.includes('w:' + x.id) && (data.examples[x.id] || []).length);
  const i = keys.indexOf('w:' + w.id);
  assert.equal(keys[i + 1], `e:${w.id}:0`);
});

test('?from=&to= reviews only that rank range, and leaves out sentences and verb forms', async () => {
  const p = await page({ search: '?from=3&to=5', approved: [] });
  const keys = p.get('items.map(i => i.key)');
  assert.ok(keys.every(k => k.startsWith('w:') || k.startsWith('e:')));
  const ids = new Set(data.words.slice(2, 5).map(w => w.id));
  assert.ok(keys.every(k => ids.has(k.split(':')[1])));
  assert.ok(keys.includes('w:' + data.words[2].id) && keys.includes('w:' + data.words[4].id) && !keys.includes('w:' + data.words[5].id));
});

test('?verbs=1 reviews only the verb forms', async () => {
  const p = await page({ search: '?verbs=1', approved: [] });
  const keys = p.get('items.map(i => i.key)');
  assert.equal(keys.length, forms.length); assert.ok(keys.every(k => k.startsWith('v:')));
});

test('junk range values fall back to the whole list instead of an empty page', async () => {
  const p = await page({ search: '?from=abc&to=xyz' });
  assert.ok(p.get('items.length') > 1000);
});

test('already-approved items and items already answered on this device are skipped', async () => {
  const first = data.words[0].id;
  const p = await page({ approved: ['w:' + first], storage: { [KEY]: JSON.stringify({ approved: ['w:' + data.words[1].id], fixes: [{ key: 'w:' + data.words[2].id, note: 'x' }] }) } });
  const keys = p.get('items.map(i => i.key)');
  for (const w of data.words.slice(0, 3)) assert.ok(!keys.includes('w:' + w.id));
  assert.ok(keys.includes('w:' + data.words[3].id));
});

test('✓ records the approval, saves it to the device and moves to the next card', async () => {
  const p = await page(); const first = p.get('items[0].key'), second = p.get('items[1].key');
  p.call('approve()');
  assert.deepEqual(JSON.parse(p.storage[KEY]).approved, [first]);
  assert.equal(p.get('index'), 1); assert.equal(p.els['#progress'].textContent, `2 / ${p.get('items.length')}`);
  assert.ok(p.view().includes(p.get('items[1].html'))); assert.ok(second);
});

test('✗ asks for a note; an empty note is refused; a real note is saved with the key', async () => {
  const p = await page(); const key = p.get('items[0].key');
  p.call('needsFix()'); assert.match(p.els['#fixbox'].innerHTML, /textarea/);
  p.els['#note'].value = '   '; p.call('saveFix()');
  assert.equal(p.get('results.fixes.length'), 0); assert.equal(p.get('index'), 0);
  p.els['#note'].value = ' should be "paani" '; p.call('saveFix()');
  assert.deepEqual(JSON.parse(p.storage[KEY]).fixes, [{ key, note: 'should be "paani"' }]);
  assert.equal(p.get('index'), 1);
});

test('closing the page and coming back resumes where the reviewer left off', async () => {
  const p = await page(); p.call('approve()'); p.call('approve()');
  const again = await page({ storage: p.storage });
  assert.equal(again.get('items.length'), p.get('items.length') - 2);
  assert.equal(again.get('results.approved.length'), 2);
});

test('"send so far" appears only after an answer and puts the results in the box, dated', async () => {
  const p = await page();
  assert.doesNotMatch(p.view(), /done so far/);
  p.call('approve()');
  assert.match(p.view(), /done so far \(1\)/);
  await p.call('sendSoFar()');
  const out = JSON.parse(p.els['#out'].value);
  assert.match(out.date, /^\d{4}-\d{2}-\d{2}$/); assert.equal(out.approved.length, 1); assert.deepEqual(out.fixes, []);
  assert.equal(p.sent.copied.length, 1); assert.equal(p.sent.shared.length, 1);
});

test('finishing shows a summary and the full results ready to send', async () => {
  const p = await page({ search: '?from=1&to=1', approved: [] });
  const n = p.get('items.length');
  for (let i = 0; i < n; i++) p.call('approve()');
  assert.match(p.view(), /All done/); assert.match(p.view(), new RegExp(`${n} looks right · 0 need a fix`));
  assert.equal(JSON.parse(p.els['#out'].value).approved.length, n);
});

test('nothing left to review says so', async () => {
  const p = await page({ search: '?from=1&to=1', approved: [], storage: { [KEY]: JSON.stringify({ approved: [...allKeys().filter(k => k.split(':')[1] === data.words[0].id)], fixes: [] }) } });
  // everything for the first word is answered: the page must not hang on an empty queue
  assert.equal(p.get('items.length'), 0);
});

test('copy failing (blocked clipboard) and a missing share sheet do not break sending', async () => {
  const p = await page(); p.call('approve()'); p.els['#out'] = { value: '{}' };
  p.ctx.navigator.clipboard.writeText = async () => { throw new Error('denied'); }; delete p.ctx.navigator.share;
  await p.call('sendResults()'); // must not throw
});

test('damaged saved results do not break the page; the reviewer just starts fresh', async () => {
  for (const bad of ['not json', '{"approved":5}', 'null', '{"fixes":[]}', '[]']) {
    const storage = { [KEY]: bad };
    const p = await page({ storage });
    assert.ok(p.get('items.length') > 0, `page dead for ${bad}`);
    p.call('approve()'); // and it can still save
    assert.equal(JSON.parse(storage[KEY]).approved.length, 1);
  }
});

test('every item card is non-empty and free of broken text', async () => {
  const p = await page({ approved: [] });
  for (const { key, html } of p.get('items')) assert.ok(html.length > 40 && !/undefined|NaN|\[object/.test(html), key);
});
