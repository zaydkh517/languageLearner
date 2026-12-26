// Profile tab pieces: settings, avatar, stats, badges, and escaping of everything the user typed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const p = await import('../../src/app/profile.js');
const sync = await import('../../src/app/sync.js');
const reset = (cards = {}, extra = {}) => { store.setState(store.migrate({ ...blankState(), cards, ...extra })); env.reset(); };
beforeEach(() => reset());

test('setProfile validates, saves and redraws', () => {
  p.setProfile('goal', '20'); assert.equal(store.state.profile.goal, 20);
  p.setProfile('theme', 'purple'); assert.equal(store.state.profile.theme, 'purple');
  p.setProfile('focus', 'ur'); assert.equal(store.state.profile.focus, 'ur');
  p.setProfile('name', '  Zayd  '); assert.equal(store.state.profile.name, 'Zayd');
  assert.equal(JSON.parse(env.storage.learnurdu1).profile.theme, 'purple');
});

test('setProfile ignores values it does not know', () => {
  p.setProfile('goal', '999'); assert.equal(store.state.profile.goal, 10);
  p.setProfile('theme', 'neon'); assert.equal(store.state.profile.theme, 'azure');
  p.setProfile('theme', '__proto__'); assert.equal(store.state.profile.theme, 'azure');
  p.setProfile('avatar', 'https://evil.example/x.png'); assert.equal(store.state.profile.avatar, '');
  p.setProfile('name', 'x'.repeat(100)); assert.equal(store.state.profile.name.length, 30);
});

test('applyProfile pushes the theme colours and language focus into the page', () => {
  const set = {}; document.documentElement.style.setProperty = (k, v) => { set[k] = v; };
  p.setProfile('theme', 'rose'); p.setProfile('focus', 'ur'); p.applyProfile();
  assert.equal(set['--brand'], '#ff4b8b'); assert.equal(document.body.dataset.focus, 'ur');
});

test('a hostile name cannot inject HTML anywhere on the card', () => {
  const name = '<img src=x onerror=alert(1)>"\'&';
  store.state.profile = { ...store.state.profile, name: name.slice(0, 30) };
  const html = p.profileCardHtml();
  assert.ok(!html.includes('<img src=x'), html); assert.ok(!html.includes('onerror=alert(1)>"'));
  assert.match(html, /&#60;img/);
});

test('avatar: only a small self-made JPEG data URL is ever put in an <img>', () => {
  const good = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  p.setProfile('avatar', good); assert.match(p.profileCardHtml(), /<img class="avatar" src="data:image\/jpeg/);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', good + '"onerror="x', 'data:image/jpeg;base64,' + 'A'.repeat(60001)]) {
    p.setProfile('avatar', bad); assert.equal(store.state.profile.avatar, '', bad.slice(0, 30));
  }
});

test('picture upload is offered only when signed in', () => {
  assert.match(p.profileCardHtml(), /Sign in below to add a picture/);
  sync.saveSession({ access_token: 'a', refresh_token: 'r', expires_in: 3600, user: { id: 'u', email: 'a@b.c' } });
  assert.match(p.profileCardHtml(), /Add picture/);
});

test('setAvatar rejects a non-image and says why, without changing the profile', async () => {
  const file = { name: 'a.jpg', type: 'image/jpeg', size: 10, slice: () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer }) };
  await p.setAvatar(file);
  assert.ok(sync.sync.msg.length > 0); assert.equal(store.state.profile.avatar, '');
  await p.setAvatar(null); // cancelled file picker: no crash
});

test('stats: review count, accuracy, best streak, and the five most-missed words in order', () => {
  const cards = Object.fromEntries(data.words.slice(0, 8).map((w, i) => [w.id, card({ right: 4, wrong: i })]));
  reset(cards, { best: 6 });
  const html = p.statsCardHtml();
  const right = 32, wrong = 28;
  assert.match(html, new RegExp(`<b>${right + wrong}</b>`)); assert.match(html, new RegExp(`<b>${Math.round(right / (right + wrong) * 100)}%</b>`)); assert.match(html, /6 days/);
  const missed = [...html.matchAll(/missed (\d+)×/g)].map(m => +m[1]);
  assert.deepEqual(missed, [7, 6, 5, 4, 3]);
});

test('stats: a new learner sees a dash, not NaN, and no "most missed" list; unknown word ids are skipped', () => {
  assert.match(p.statsCardHtml(), /–/); assert.doesNotMatch(p.statsCardHtml(), /NaN|Most missed/);
  reset({ ghost: card({ wrong: 5 }) });
  assert.doesNotMatch(p.statsCardHtml(), /Most missed/);
});

test('stats: word text is escaped', () => {
  store.setData({ words: [{ id: 'x', en: '<b>bold</b>', urTr: '<i>', pos: 'noun', ur: 'u', pa: 'p', paTr: 'p' }], sentences: [], examples: {}, guideData: data.guide, approved: [] });
  reset({ x: card({ wrong: 2 }) });
  assert.ok(!p.statsCardHtml().includes('<b>bold'));
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
});

test('badges: each unlocks exactly at its threshold', () => {
  const earned = () => [...p.badgesCardHtml().matchAll(/pill ok">★ ([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(earned(), []);
  reset({}, { best: 3, xp: 499 }); assert.deepEqual(earned(), ['3-day streak']);
  reset({}, { best: 7, xp: 500 }); assert.deepEqual(earned(), ['3-day streak', '7-day streak', '500 XP']);
  reset({}, { best: 30 }); assert.equal(earned().length, 3);
  reset({ [data.words[0].id]: card({ box: 5 }) }); assert.deepEqual(earned(), ['First word mastered']);
  reset(Object.fromEntries(data.words.slice(0, 99).map(w => [w.id, card({ box: 1 })]))); assert.ok(!earned().includes('100 words started'));
  reset(Object.fromEntries(data.words.slice(0, 100).map(w => [w.id, card({ box: 1 })]))); assert.ok(earned().includes('100 words started'));
});
