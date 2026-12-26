// Cloud sync end to end against a fake Supabase: sign-in, merge, upload, failures, and hostile server data.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, blankState, card, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const s = await import('../../src/app/sync.js');
const { STORAGE_KEY } = await import('../../src/app/config.js');
const id = data.words[0].id, id2 = data.words[1].id;

const session = { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, user: { id: 'user-1', email: 'me@example.com' } };
const ok = body => ({ ok: true, status: 200, json: async () => body });
const fail = (status, body) => ({ ok: false, status, json: async () => body });

// A tiny fake server: one stored row, plus whatever the test wants for auth.
function server({ row = null, rejectUpload = null } = {}) {
  const calls = { rows: 0, uploads: [] };
  env.setFetch(async (url, opts = {}) => {
    if (url.includes('/rest/v1/progress') && (opts.method || 'GET') === 'GET') { calls.rows++; return ok(row ? [{ data: row }] : []); }
    if (url.includes('/rest/v1/progress')) { if (rejectUpload) return fail(...rejectUpload); calls.uploads.push(JSON.parse(opts.body)); return ok(null); }
    if (url.includes('grant_type=password') || url.includes('/auth/v1/signup')) return ok(session);
    throw new Error('unexpected ' + url);
  });
  return calls;
}
beforeEach(() => { mock.timers.reset(); env.reset(); store.setState(store.migrate(blankState())); Object.assign(s.sync, { email: '', msg: '', busy: false, timer: null }); });
const signedIn = () => s.saveSession(session);

test('syncNow does nothing and makes no request when signed out', async () => {
  const calls = server(); await s.syncNow();
  assert.equal(env.fetchCalls.length, 0); assert.equal(calls.rows, 0);
});

test('syncNow uploads progress for the signed-in user with the bearer token', async () => {
  signedIn(); const calls = server();
  store.state.xp = 50; store.state.cards[id] = card({ right: 2, box: 1, due: 1.8e12 });
  await s.syncNow();
  assert.equal(calls.uploads.length, 1);
  assert.equal(calls.uploads[0].user_id, 'user-1');
  assert.equal(calls.uploads[0].data.xp, 50);
  assert.match(s.sync.msg, /^Synced/);
  const up = env.fetchCalls.find(c => c.opts?.method === 'POST');
  assert.equal(up.opts.headers.Authorization, 'Bearer AT');
  assert.match(up.opts.headers.Prefer, /merge-duplicates/);
});

test('syncNow merges the cloud copy: more-answered card wins, XP is the max, local-only cards survive', async () => {
  signedIn();
  const remote = { cards: { [id]: card({ right: 9, box: 4, due: 1.8e12 }), [id2]: card({ right: 1, due: 1.8e12 }) }, xp: 300, updated: 1 };
  server({ row: remote });
  store.state.xp = 100; store.state.updated = 5;
  store.state.cards[id] = card({ right: 2, box: 1, due: 1.8e12 });
  await s.syncNow();
  assert.equal(store.state.cards[id].right, 9);
  assert.ok(store.state.cards[id2]);
  assert.equal(store.state.xp, 300);
  assert.equal(JSON.parse(env.storage[STORAGE_KEY]).xp, 300, 'merged result is stored locally too');
});

test('a hostile cloud row is sanitized before it touches local progress', async () => {
  signedIn();
  server({ row: { cards: { [id]: { box: '<img onerror=1>', due: '9e999', right: 3 }, '<script>': card() }, xp: '<b>', profile: { name: '<img src=x onerror=1>', avatar: 'javascript:1' }, evil: 1 } });
  await s.syncNow();
  const text = JSON.stringify(store.state);
  assert.ok(!text.includes('<script>') && !text.includes('javascript:') && !text.includes('"evil"'));
  assert.ok(Number.isFinite(store.state.xp));
  // A name is plain text, kept as typed and escaped when drawn.
  const { profileCardHtml } = await import('../../src/app/profile.js');
  assert.ok(!profileCardHtml().includes('<img src=x'));
});

test('a cloud row with no cards fails the sync with a message and keeps local progress', async () => {
  signedIn(); server({ row: { nothing: true } });
  store.state.xp = 12;
  await s.syncNow();
  assert.match(s.sync.msg, /Sync failed/); assert.equal(store.state.xp, 12); assert.equal(s.sync.busy, false);
});

test('server errors are reported, never thrown, and a later sync can run', async () => {
  signedIn();
  server({ rejectUpload: [401, { message: 'JWT expired' }] });
  await s.syncNow();
  assert.equal(s.sync.msg, 'Sync failed: JWT expired'); assert.equal(s.sync.busy, false);
  const calls = server(); await s.syncNow();
  assert.equal(calls.uploads.length, 1);
});

test('network down: message, busy flag released', async () => {
  signedIn(); env.setFetch(async () => { throw new TypeError('Failed to fetch'); });
  await s.syncNow();
  assert.match(s.sync.msg, /Failed to fetch/); assert.equal(s.sync.busy, false);
});

test('two syncs at once: the second is ignored', async () => {
  signedIn(); const calls = server();
  await Promise.all([s.syncNow(), s.syncNow(), s.syncNow()]);
  assert.equal(calls.uploads.length, 1);
});

test('scheduleSync waits, restarts its timer on every change, and syncs once', async () => {
  signedIn(); const calls = server();
  mock.timers.enable({ apis: ['setTimeout'] });
  s.scheduleSync(); mock.timers.tick(3000); s.scheduleSync(); mock.timers.tick(3000);
  assert.equal(env.fetchCalls.length, 0, 'still waiting');
  mock.timers.tick(1500);
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(calls.rows, 1);
});

test('scheduleSync is a no-op when signed out', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  s.scheduleSync(); mock.timers.tick(10000);
  assert.equal(env.fetchCalls.length, 0);
});

// ---------- sign in / out ----------

const fillForm = (email, password) => { env.el('#syncEmail').value = email; env.el('#syncPassword').value = password; };

test('sign in: trims the email, stores the session, then syncs', async () => {
  const calls = server(); fillForm('  me@example.com ', 'secret1');
  await s.signInWith(false);
  const call = env.fetchCalls[0];
  assert.match(call.url, /grant_type=password/); assert.deepEqual(JSON.parse(call.opts.body), { email: 'me@example.com', password: 'secret1' });
  assert.equal(s.getAuth().email, 'me@example.com');
  await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  assert.equal(calls.rows, 1);
});

test('create account uses the signup endpoint', async () => {
  server(); fillForm('a@b.c', 'secret1'); await s.signInWith(true);
  assert.match(env.fetchCalls[0].url, /\/auth\/v1\/signup/);
});

test('wrong password: shows the server message, stays signed out, keeps the typed email', async () => {
  env.setFetch(async () => fail(400, { error_description: 'Invalid login credentials' }));
  fillForm('me@example.com', 'nope'); await s.signInWith(false);
  assert.equal(s.sync.msg, 'Invalid login credentials'); assert.equal(s.getAuth(), null); assert.equal(s.sync.email, 'me@example.com');
});

test('sign-up that returns no session (email confirmation on) explains what to change', async () => {
  env.setFetch(async () => ok({ user: { id: 'x' } }));
  fillForm('a@b.c', 'secret1'); await s.signInWith(true);
  assert.match(s.sync.msg, /Confirm email/); assert.equal(s.getAuth(), null);
});

test('sign out forgets the session and leaves progress alone', () => {
  signedIn(); store.state.xp = 8; s.signOut();
  assert.equal(s.getAuth(), null); assert.equal(store.state.xp, 8);
});

// ---------- merge properties ----------

const mk = (cards, extra = {}) => ({ cards, xp: 0, best: 0, updated: 0, ...extra });

test('mergeStates never loses a card, whichever side has it', () => {
  const a = mk({ x: card({ right: 1 }), y: card() }), b = mk({ y: card({ right: 5 }), z: card() });
  for (const m of [s.mergeStates(a, b), s.mergeStates(b, a)]) assert.deepEqual(Object.keys(m.cards).sort(), ['x', 'y', 'z']);
});

test('mergeStates: same answer count keeps the NEWER device copy; merging twice changes nothing', () => {
  const a = mk({ x: card({ right: 2, box: 3 }) }, { updated: 9 }), b = mk({ x: card({ right: 2, box: 1 }) }, { updated: 1 });
  assert.equal(s.mergeStates(a, b).cards.x.box, 3);
  const once = s.mergeStates(a, b);
  assert.deepEqual(s.mergeStates(once, b), once);
});

test('mergeStates: XP and best streak are the max, profile comes from the newer copy', () => {
  const a = mk({}, { xp: 10, best: 9, updated: 1, profile: { name: 'old' } }), b = mk({}, { xp: 50, best: 2, updated: 2, profile: { name: 'new' } });
  const m = s.mergeStates(a, b);
  assert.deepEqual([m.xp, m.best, m.profile.name, m.updated], [50, 9, 'new', 2]);
});

test('mergeStates with an empty side returns the other side\'s cards', () => {
  assert.deepEqual(s.mergeStates(mk({}), mk({ q: card({ right: 1 }) })).cards.q.right, 1);
  assert.deepEqual(s.mergeStates(mk({ q: card({ right: 1 }) }), mk({})).cards.q.right, 1);
});
