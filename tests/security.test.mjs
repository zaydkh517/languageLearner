// Run: npm run test:security. Checks sync/auth logic (sync.js) and the Netlify security headers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const file = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// Load sync.js in a sandbox with a fake localStorage and fetch.
function load(fetchImpl = async () => { throw new Error('unexpected fetch'); }) {
  const store = {}, calls = [];
  const ctx = {
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    fetch: async (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts); },
    document: { querySelector: () => null }, showTab() {}, Date,
  };
  vm.createContext(ctx);
  const api = vm.runInContext(file('sync.js') + '\n({ api, saveSession, accessToken, mergeStates, escapeText, syncCardHtml, getAuth, signOut, sync })', ctx);
  return { ...api, store, calls };
}
const reply = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });
const session = { access_token: 'A1', refresh_token: 'R1', expires_in: 3600, user: { id: 'u1', email: 'a@b.c' } };

test('not signed in: no token is ever produced', async () => {
  const s = load();
  await assert.rejects(s.accessToken(), /Not signed in/);
  assert.equal(s.calls.length, 0);
});

test('a still-valid token is reused without a network call', async () => {
  const s = load();
  s.saveSession(session);
  assert.equal(await s.accessToken(), 'A1');
  assert.equal(s.calls.length, 0);
});

test('an expired token is refreshed with the refresh token and replaced', async () => {
  const s = load(reply({ ...session, access_token: 'A2', refresh_token: 'R2' }));
  s.saveSession({ ...session, expires_in: 0 }); // already expired
  assert.equal(await s.accessToken(), 'A2');
  assert.match(s.calls[0].url, /grant_type=refresh_token/);
  assert.equal(JSON.parse(s.calls[0].opts.body).refresh_token, 'R1');
  assert.equal(s.getAuth().refresh, 'R2');
});

test('failed refresh surfaces an error, never a stale token', async () => {
  const s = load(reply({ msg: 'Invalid Refresh Token' }, false, 400));
  s.saveSession({ ...session, expires_in: 0 });
  await assert.rejects(s.accessToken(), /Invalid Refresh Token/);
});

test('api: server errors throw; requests carry the key and bearer token', async () => {
  const s = load(reply({ message: 'nope' }, false, 401));
  await assert.rejects(s.api('/x', { token: 'T' }), /nope/);
  assert.equal(s.calls[0].opts.headers.Authorization, 'Bearer T');
  assert.ok(s.calls[0].opts.headers.apikey);
});

test('api: non-JSON error body still throws', async () => {
  const s = load(async () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }));
  await assert.rejects(s.api('/x'), /Error 502/);
});

test('sign out removes the session', () => {
  const s = load();
  s.saveSession(session);
  s.signOut();
  assert.equal(s.getAuth(), null);
});

test('corrupt stored session is treated as signed out', () => {
  const s = load();
  s.store['learnurdu-auth'] = '{not json';
  assert.equal(s.getAuth(), null);
});

test('profile card escapes a hostile email, message and typed email', () => {
  const s = load();
  const evil = '"><img src=x onerror=alert(1)>';
  s.sync.email = evil; s.sync.msg = evil;
  assert.ok(!s.syncCardHtml().includes('<img'));
  s.saveSession({ ...session, user: { id: 'u1', email: evil } });
  assert.ok(!s.syncCardHtml().includes('<img'));
});

test('escapeText escapes all five HTML-significant characters', () => {
  assert.ok(!/[<>"'&]/.test(load().escapeText(`<>"'&`).replace(/&#\d+;/g, '')));
});

test('mergeStates keeps the card with more answers and the larger xp', () => {
  const { mergeStates } = load();
  const a = { updated: 2, cards: { x: { right: 1, wrong: 0 } }, xp: 5, best: 1 };
  const b = { updated: 1, cards: { x: { right: 9, wrong: 0 }, y: { right: 1, wrong: 0 } }, xp: 50, best: 0 };
  const m = mergeStates(a, b);
  assert.equal(m.cards.x.right, 9);
  assert.ok(m.cards.y);
  assert.equal(m.xp, 50);
});

test('only a publishable Supabase key is shipped, never a service key', () => {
  for (const f of ['sync.js', 'app.js', 'index.html', 'sw.js'])
    assert.ok(!/service_role|sb_secret_/.test(file(f)), f);
  assert.match(file('sync.js'), /SUPABASE_KEY = 'sb_publishable_/);
});

test('auth tokens are stored apart from progress (so they are never uploaded)', () => {
  assert.ok(!/learnurdu-auth/.test(file('app.js').replace(/\/\/.*$/gm, '')));
});

test('_headers: CSP blocks framing, other origins and plugins', () => {
  const h = file('_headers');
  const csp = h.match(/Content-Security-Policy: (.*)/)[1];
  assert.match(h, /X-Content-Type-Options: nosniff/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /default-src 'self'/);
  assert.ok(!/(^|[ ;])\*|http:\/\//.test(csp), 'no wildcard or plain-http sources');
  assert.deepEqual(csp.match(/connect-src ([^;]*)/)[1].split(' '), ["'self'", 'https://qbtauoqmiepqkgiexuyl.supabase.co']);
});

test('no page loads a script from another origin', () => {
  for (const f of readdirSync(new URL('..', import.meta.url)).filter(f => f.endsWith('.html')))
    assert.ok(!/<script[^>]+src=["']?(https?:)?\/\//i.test(file(f)), f);
});
