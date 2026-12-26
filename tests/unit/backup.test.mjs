// Backups and cloud copies are untrusted input. They must never inject HTML, crash the page or poison state.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const backup = await import('../../src/app/backup.js');
const { MAX_BOX, STORAGE_KEY } = await import('../../src/app/config.js');
const id = data.words[0].id;
beforeEach(() => { env.reset(); store.setState(store.migrate(blankState())); });

const ALLOWED = ['cards', 'xp', 'streak', 'last', 'quiz', 'verifiedOnly', 'best', 'profile', 'verbs', 'updated', 'goalDay', 'goalCount'];
// Every number in the result must be finite, or JSON turns it into null and the app shows "null XP".
function assertClean(s) {
  assert.deepEqual(Object.keys(s).filter(k => !ALLOWED.includes(k)), [], 'unknown top-level field kept');
  for (const k of ['xp', 'streak', 'last', 'best', 'updated', 'goalDay', 'goalCount']) assert.ok(Number.isFinite(s[k]) && s[k] >= 0, `${k} = ${s[k]}`);
  assert.ok(Number.isFinite(s.quiz.right) && Number.isFinite(s.quiz.wrong));
  for (const [cid, c] of Object.entries(s.cards)) {
    assert.ok(data.words.some(w => w.id === cid), `unknown card id ${cid}`);
    assert.deepEqual(Object.keys(c).sort(), ['box', 'due', 'miss', 'right', 'wrong']);
    assert.ok(Number.isInteger(c.box) && c.box >= 0 && c.box <= MAX_BOX);
    for (const k of ['due', 'right', 'wrong']) assert.ok(Number.isFinite(c[k]) && c[k] >= 0, `${cid}.${k} = ${c[k]}`);
    assert.equal(typeof c.miss, 'boolean');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'must survive a save/load round trip unchanged');
}

test('a real export imports back to the same progress', () => {
  store.state.xp = 120; store.state.streak = 3; store.state.cards[id] = card({ box: 3, due: 1.8e12, right: 4, wrong: 1 });
  const back = backup.sanitizeState(JSON.parse(JSON.stringify(store.state)));
  assert.equal(back.xp, 120);
  assert.deepEqual(back.cards[id], store.state.cards[id]);
  assertClean(back);
});

test('rejects data with no cards', () => {
  for (const bad of [null, undefined, 5, 'x', {}, { cards: null }]) assert.throws(() => backup.sanitizeState(bad), /missing cards/, String(bad));
});

test('drops unknown card ids and unknown fields', () => {
  const s = backup.sanitizeState({ cards: { [id]: card({ box: 1 }), '<script>alert(1)</script>': card(), constructor: card(), __proto__: card() }, evil: '<img src=x onerror=1>', xp: 5 });
  assert.deepEqual(Object.keys(s.cards), [id]);
  assert.ok(!JSON.stringify(s).includes('onerror'));
  assertClean(s);
});

test('coerces strings, clamps box, ignores HTML in numeric fields', () => {
  const s = backup.sanitizeState({ cards: { [id]: { box: '99', due: '<b>', right: '7', wrong: {}, miss: 'yes' } }, xp: '<img src=x>', streak: '4', quiz: { right: '3', wrong: [] } });
  assert.equal(s.cards[id].box, MAX_BOX);
  assert.equal(s.cards[id].right, 7);
  assert.equal(s.cards[id].wrong, 0);
  assert.equal(s.cards[id].miss, true);
  assert.equal(s.xp, 0);
  assert.equal(s.streak, 4);
  assert.deepEqual(s.quiz, { right: 3, wrong: 0 });
  assertClean(s);
});

test('Infinity, NaN and negatives are not carried into progress', () => {
  const s = backup.sanitizeState({ cards: { [id]: { box: -4, due: '9e999', right: -5, wrong: 'Infinity' } }, xp: '9e999', streak: -3, last: 'Infinity', best: -1, updated: '-Infinity' });
  assertClean(s);
});

test('a hostile profile falls back to safe defaults', () => {
  const s = backup.sanitizeState({ cards: {}, profile: { name: '<img src=x onerror=alert(1)>'.repeat(5), theme: '__proto__', goal: '7', focus: 'constructor', avatar: 'data:image/jpeg;base64,AAAA" onerror="alert(1)' } });
  assert.equal(s.profile.theme, 'azure'); assert.equal(s.profile.goal, 10); assert.equal(s.profile.focus, 'both'); assert.equal(s.profile.avatar, '');
  assert.ok(s.profile.name.length <= 30);
});

test('prototype pollution through a backup is impossible', () => {
  backup.sanitizeState(JSON.parse('{"cards":{},"__proto__":{"polluted":1},"profile":{"__proto__":{"polluted":2}}}'));
  assert.equal({}.polluted, undefined);
});

test('fuzz: 2000 random junk backups either throw "missing cards" or come out clean', () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const junk = () => [null, undefined, NaN, Infinity, -Infinity, -1, 0, 1.5, 1e308, '', 'abc', '9e999', '<b>x</b>', true, false, [], {}, [1, 2], { a: 1 }, () => 1][Math.floor(rnd() * 20)];
  const obj = () => ({ box: junk(), due: junk(), right: junk(), wrong: junk(), miss: junk() });
  for (let i = 0; i < 2000; i++) {
    const input = { cards: rnd() < 0.1 ? junk() : { [id]: rnd() < 0.2 ? junk() : obj(), [data.words[1].id]: obj() }, xp: junk(), streak: junk(), last: junk(), best: junk(), updated: junk(), quiz: rnd() < 0.5 ? junk() : { right: junk(), wrong: junk() }, profile: junk(), verbs: junk(), verifiedOnly: junk() };
    let out;
    try { out = backup.sanitizeState(input); } catch (e) { assert.match(e.message, /missing cards/); continue; }
    assertClean(out);
  }
});

test('importBackup: a valid file replaces the state, saves it and shows Profile', async () => {
  const file = { text: async () => JSON.stringify({ cards: { [id]: card({ box: 2 }) }, xp: 77 }) };
  await backup.importBackup(file);
  assert.equal(store.state.xp, 77);
  assert.equal(JSON.parse(env.storage[STORAGE_KEY]).xp, 77);
  assert.deepEqual(env.alerts, []);
});

test('importBackup: junk files only raise one alert and leave progress untouched', async () => {
  store.state.xp = 5;
  for (const text of ['not json', '{}', '[]', 'null', '']) await backup.importBackup({ text: async () => text });
  assert.equal(env.alerts.length, 5);
  assert.equal(store.state.xp, 5);
});

test('exportBackup downloads the current progress as learnurdu-backup.json', async () => {
  const link = { click() { this.clicked = true; } }; let blob;
  document.createElement = () => link; URL.createObjectURL = b => { blob = b; return 'blob:x'; };
  store.state.xp = 9;
  backup.exportBackup();
  assert.equal(link.download, 'learnurdu-backup.json'); assert.ok(link.clicked);
  assert.equal(JSON.parse(await blob.text()).xp, 9);
});
