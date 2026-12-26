// Offline service worker: precache list is complete, cache-first, audio caching, old caches cleaned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readdirSync } from 'node:fs';
import { readText } from '../helpers/env.mjs';

const src = readText('public/sw.js');
const pub = new URL('../../public/', import.meta.url);

// Run sw.js against a fake cache storage.
function boot({ network = async () => ({ ok: true, clone() { return this; } }), caches: initial = {} } = {}) {
  const handlers = {}, stores = Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, new Map(Object.entries(v))])), fetched = [];
  const cache = name => ({
    addAll: async urls => { for (const u of urls) (stores[name] ??= new Map()).set(u, 'precached:' + u); },
    put: async (req, res) => { (stores[name] ??= new Map()).set(req.url, res); },
  });
  const ctx = {
    addEventListener: (t, f) => { handlers[t] = f; }, URL,
    caches: {
      open: async n => { stores[n] ??= new Map(); return cache(n); },
      keys: async () => Object.keys(stores),
      delete: async n => delete stores[n],
      match: async req => { for (const m of Object.values(stores)) { const hit = m.get(req.url) ?? m.get(new URL(req.url).pathname.slice(1)); if (hit) return hit; } },
    },
    fetch: async req => { fetched.push(req.url); return network(req); },
  };
  vm.runInNewContext(src, ctx);
  const run = async (type, event) => { let p; handlers[type]({ ...event, waitUntil: x => { p = x; }, respondWith: x => { p = x; } }); return p; };
  return { run, stores, fetched, ctx };
}
const FILES = vm.runInNewContext(src.replace(/addEventListener[\s\S]*$/, '') + ';FILES');
const CACHE = vm.runInNewContext(src.replace(/addEventListener[\s\S]*$/, '') + ';CACHE');

test('every file in the precache list exists, so install can never fail on a 404', () => {
  for (const f of FILES) if (f !== './') assert.ok(existsSync(new URL(f, pub)), `${f} is listed but missing`);
});

test('the precache list has no duplicates', () => assert.equal(new Set(FILES).size, FILES.length));

test('the pages, scripts, styles and data the app needs are all precached (else offline breaks)', () => {
  const need = ['index.html', 'review.html', 'js/app.js', 'js/review.js', 'css/style.css', 'manifest.webmanifest', 'audio/index.json',
    ...readdirSync(new URL('data/', pub)).filter(f => f.endsWith('.json')).map(f => 'data/' + f),
    ...readdirSync(new URL('data/verbs/', pub)).map(f => 'data/verbs/' + f), ...readdirSync(new URL('fonts/', pub)).map(f => 'fonts/' + f)];
  const missing = need.filter(f => !FILES.includes(f));
  assert.deepEqual(missing, []);
});

test('the cache name carries a version number (bump it when files change)', () => assert.match(CACHE, /^learnurdu-\d+$/));

test('install precaches everything', async () => {
  const sw = boot(); await sw.run('install', {});
  assert.equal(sw.stores[CACHE].size, FILES.length);
});

test('activate deletes old app caches but keeps the current one and the audio cache', async () => {
  const sw = boot({ caches: { 'learnurdu-1': {}, [CACHE]: {}, 'learnurdu-audio': {}, 'learnurdu-27': {} } });
  await sw.run('activate', {});
  assert.deepEqual(Object.keys(sw.stores).sort(), [CACHE, 'learnurdu-audio'].sort());
});

test('fetch is cache-first: a cached file never touches the network', async () => {
  const sw = boot({ caches: { [CACHE]: { 'http://x/js/app.js': 'CACHED' } } });
  assert.equal(await sw.run('fetch', { request: { url: 'http://x/js/app.js' } }), 'CACHED');
  assert.deepEqual(sw.fetched, []);
});

test('fetch falls back to the network, and saves Urdu audio for next time (not other files)', async () => {
  const sw = boot();
  await sw.run('fetch', { request: { url: 'http://x/audio/ur/w-water.mp3' } });
  await new Promise(r => setImmediate(r));
  assert.ok(sw.stores['learnurdu-audio'].has('http://x/audio/ur/w-water.mp3'));
  await sw.run('fetch', { request: { url: 'http://x/data/other.json' } });
  await new Promise(r => setImmediate(r));
  assert.equal(sw.stores['learnurdu-audio'].size, 1);
});

test('failed network responses are not cached', async () => {
  const sw = boot({ network: async () => ({ ok: false, clone() { return this; } }) });
  await sw.run('fetch', { request: { url: 'http://x/audio/ur/w-missing.mp3' } });
  await new Promise(r => setImmediate(r));
  assert.ok(!sw.stores['learnurdu-audio'] || sw.stores['learnurdu-audio'].size === 0);
});
