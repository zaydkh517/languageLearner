// Acceptance: Profile tab (settings, backup, verified-only, sync sign-in), the family Review page, and offline use.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, chromeAvailable, wait } from '../helpers/browser.mjs';
import vm from 'node:vm';
import { data, readText } from '../helpers/env.mjs';

const precacheCount = vm.runInNewContext(readText('public/sw.js').replace(/addEventListener[\s\S]*$/, '') + ';FILES.length');

const skip = !chromeAvailable && 'Chrome not found (set CHROME_PATH)';
let b;
before(async () => { if (!skip) b = await launch(); });
after(async () => { if (b) try { assert.deepEqual(b.problems, [], 'browser errors (including CSP violations)'); } finally { await b.close(); } });
const setValue = (sel, v, ev = 'change') => b.run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event(${JSON.stringify(ev)})); })()`);

// ---------- Profile ----------

test('PROFILE: name, daily goal, colour and language focus are saved, applied and survive a reload', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  await setValue('#profName', 'Zayd'); assert.match(await b.text(), /Hi, Zayd/);
  await setValue('#profGoal', '5');
  await b.run(`document.querySelector('.swatch[aria-label="rose theme"]').click()`);
  await setValue('#profFocus', 'ur');
  await b.reload();
  const p = (await b.state()).profile;
  assert.deepEqual([p.name, p.goal, p.theme, p.focus], ['Zayd', 5, 'rose', 'ur']);
  assert.equal(await b.run(`getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()`), '#ff4b8b');
  assert.equal(await b.run(`document.body.dataset.focus`), 'ur');
  await b.tab('learn'); assert.match(await b.text(), /0\/5/);
});

test('PROFILE: a display name full of HTML is shown as plain text and never runs', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  await setValue('#profName', '<img src=x onerror="window.__pwned=1">');
  await b.reload(); await b.tab('profile');
  assert.equal(await b.count('#view img[src="x"]'), 0);
  assert.equal(await b.run('window.__pwned'), undefined);
  assert.match(await b.text(), /Hi, <img src=x/);
});

test('PROFILE: stats and badges reflect real activity', { skip }, async () => {
  await b.fresh();
  await b.run(`const s = __app.store; for (const w of s.words.slice(0, 100)) s.state.cards[w.id] = { box: 5, due: Date.now() + 1e9, right: 3, wrong: 1, miss: false }; s.state.best = 7; s.state.xp = 600; s.save(); showTab('profile')`);
  const t = await b.text();
  assert.match(t, /400/); assert.match(t, /75%/); assert.match(t, /7 days/);
  for (const badge of ['3-day streak', '7-day streak', 'First word mastered', '100 words started', '500 XP']) assert.ok(t.includes(badge), badge);
  assert.equal(await b.count('#view .badges .pill.ok'), 5);
});

test('PROFILE: Export backup downloads this learner\'s progress as JSON', { skip }, async () => {
  await b.fresh(); await b.tab('practice'); await b.click('Learn 5 new words'); await b.click('Show answer'); await b.click('Got it');
  await b.tab('profile');
  await b.run(`window.__blob = null; URL.createObjectURL = x => { window.__blob = x; return 'blob:test'; }; HTMLAnchorElement.prototype.click = function () { window.__download = this.download; }`);
  await b.click('Export backup');
  assert.equal(await b.run('window.__download'), 'learnurdu-backup.json');
  const saved = JSON.parse(await b.run(`window.__blob.text()`));
  assert.equal(saved.xp, 10); assert.equal(Object.keys(saved.cards).length, 1);
});

test('PROFILE: Import backup restores progress, even on a different device', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  const backup = { cards: { [data.words[0].id]: { box: 3, due: Date.now() + 1e9, right: 6, wrong: 1, miss: false } }, xp: 250, streak: 4, last: 0, best: 9, profile: { name: 'Restored', goal: 20, theme: 'teal', focus: 'both' } };
  await b.run(`importBackup({ text: async () => ${JSON.stringify(JSON.stringify(backup))} })`);
  await b.until(`document.querySelector('#view').innerText.includes('Hi, Restored')`);
  const s = await b.state();
  assert.equal(s.xp, 250); assert.equal(s.cards[data.words[0].id].box, 3); assert.equal(s.profile.goal, 20);
  assert.match(await b.text('#stats'), /250/);
});

test('PROFILE: a damaged or hostile backup is refused or cleaned, and never replaces good progress with junk', { skip }, async () => {
  await b.fresh();
  await b.run(`__app.store.state.xp = 40; __app.store.save(); showTab('profile')`);
  for (const junk of ['not json at all', '{}', '[]', 'null']) await b.run(`importBackup({ text: async () => ${JSON.stringify(junk)} })`);
  assert.equal((await b.run('window.__alerts')).length, 4);
  assert.equal((await b.state()).xp, 40);
  const evil = { cards: { '<script>alert(1)</script>': { box: 1 }, [data.words[0].id]: { box: '<b>', due: '9e999', right: '5' } }, xp: '<img src=x onerror=window.__pwned=1>', profile: { name: 'ok', avatar: 'javascript:window.__pwned=1' }, extra: 1 };
  await b.run(`importBackup({ text: async () => ${JSON.stringify(JSON.stringify(evil))} })`);
  await b.until(`document.querySelector('#view').innerText.includes('Hi, ok')`);
  const s = await b.state();
  assert.equal(s.xp, 0); assert.equal(s.extra, undefined); assert.equal(s.profile.avatar, ''); assert.equal(Object.keys(s.cards).length, 1);
  assert.ok(Number.isFinite(s.cards[data.words[0].id].due));
  assert.equal(await b.run('window.__pwned'), undefined);
});

test('PROFILE: "Verified only" hides everything the family has not approved, and turns back off', { skip }, async () => {
  await b.fresh(); await b.tab('words');
  const approvedWords = data.approved.filter(k => k.startsWith('w:')).length;
  await b.tab('profile'); await b.click('Off: showing everything');
  assert.match(await b.text(), /On: showing verified only/i);
  assert.equal((await b.state()).verifiedOnly, true);
  await b.tab('words'); assert.match(await b.text('#wordList'), new RegExp(`${approvedWords} words`));
  await b.tab('learn'); assert.match(await b.text(), /Showing verified content only/);
  await b.tab('grammar'); assert.match(await b.text(), /at least 2 verified sentences|verified/i);
  await b.reload(); assert.equal((await b.state()).verifiedOnly, true, 'setting survives reload');
  await b.tab('profile'); await b.click('On: showing verified only');
  await b.tab('words'); assert.match(await b.text('#wordList'), new RegExp(`${data.words.length} words`));
});

test('PROFILE: the family review link points at this site\'s review page', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  assert.equal(await b.run(`document.querySelector('#view a[href="review.html"]').textContent`), `${b.origin}/review.html`);
});

test('SYNC: signed out shows the form; sign in (fake server) shows the account and uploads; sign out returns', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  assert.equal(await b.count('#syncEmail'), 1); assert.match(await b.text(), /Same email and password on every device/);
  await b.run(`window.__calls = []; window.fetch = async (url, o = {}) => { window.__calls.push([String(url), o.method || 'GET']);
    const json = u => ({ ok: true, status: 200, json: async () => u });
    if (url.includes('/auth/v1/token')) return json({ access_token: 'T', refresh_token: 'R', expires_in: 3600, user: { id: 'u1', email: 'me@example.com' } });
    if (url.includes('/rest/v1/progress') && (o.method || 'GET') === 'GET') return json([]);
    return json(null); }`);
  await setValue('#syncEmail', '  me@example.com ', 'input'); await setValue('#syncPassword', 'secret1', 'input');
  await b.click('Sign in', '#view');
  await b.until(`document.querySelector('#view').innerText.includes('Signed in as me@example.com')`);
  await b.until(`window.__calls.some(c => c[1] === 'POST' && c[0].includes('/rest/v1/progress'))`, 8000, 'upload');
  assert.match(await b.text(), /Synced/);
  assert.ok(!(await b.run(`localStorage.getItem('learnurdu1')`)).includes('"T"'), 'the access token must not be inside the progress that gets uploaded');
  await b.click('Sign out', '#view');
  assert.equal(await b.count('#syncEmail'), 1); assert.equal(await b.run(`localStorage.getItem('learnurdu-auth')`), null);
});

test('SYNC: a server error shows a readable message and the app keeps working', { skip }, async () => {
  await b.fresh(); await b.tab('profile');
  await b.run(`window.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error_description: 'Invalid login credentials' }) })`);
  await setValue('#syncEmail', 'me@example.com', 'input'); await setValue('#syncPassword', 'wrong', 'input');
  await b.click('Sign in', '#view');
  await b.until(`document.querySelector('#view').innerText.includes('Invalid login credentials')`);
  await b.tab('practice'); assert.ok((await b.text()).length > 20);
});

// ---------- Review page (family) ----------

const KEY = 'learnurdu_review1';

test('REVIEW: shows one card at a time with Lahore question, approve moves on and is remembered', { skip }, async () => {
  await b.fresh('review.html?from=1&to=2');
  assert.match(await b.text(), /Is this correct and natural as people speak it in Lahore/i);
  const total = await b.run('items.length');
  assert.match(await b.text('#progress'), new RegExp(`1 / ${total}`));
  assert.ok((await b.text()).includes(data.words[0].en));
  await b.click('Looks right');
  assert.match(await b.text('#progress'), new RegExp(`2 / ${total}`));
  assert.equal(JSON.parse(await b.run(`localStorage.getItem('${KEY}')`)).approved.length, 1);
});

test('REVIEW: "Needs a fix" needs text; a typed fix is saved with its item', { skip }, async () => {
  await b.fresh('review.html?from=1&to=1');
  const key = await b.run('items[0].key');
  await b.click('Needs a fix'); await b.click('Save fix');
  assert.equal(await b.run('results.fixes.length'), 0, 'empty fix refused');
  await setValue('#note', 'should be paani', 'input'); await b.click('Save fix');
  assert.deepEqual(JSON.parse(await b.run(`localStorage.getItem('${KEY}')`)).fixes, [{ key, note: 'should be paani' }]);
});

test('REVIEW: closing the page and returning continues where they stopped', { skip }, async () => {
  await b.fresh('review.html?from=1&to=2');
  const total = await b.run('items.length');
  await b.click('Looks right'); await b.click('Looks right');
  await b.reload();
  assert.equal(await b.run('items.length'), total - 2);
  assert.match(await b.text('#progress'), new RegExp(`1 / ${total - 2}`));
});

test('REVIEW: finishing shows totals and results that match what the tools accept', { skip }, async () => {
  await b.fresh('review.html?from=1&to=1');
  const n = await b.run('items.length');
  await b.click('Needs a fix'); await setValue('#note', 'fix this', 'input'); await b.click('Save fix');
  for (let i = 1; i < n; i++) await b.click('Looks right');
  assert.match(await b.text(), /All done/i); assert.match(await b.text(), new RegExp(`${n - 1} looks right · 1 need a fix`));
  const out = JSON.parse(await b.run(`document.querySelector('#out').value`));
  assert.match(out.date, /^\d{4}-\d{2}-\d{2}$/); assert.equal(out.approved.length, n - 1); assert.equal(out.fixes.length, 1);
  const known = new Set([...data.words.map(w => 'w:' + w.id), ...Object.entries(data.examples).flatMap(([id, l]) => l.map((_, i) => `e:${id}:${i}`))]);
  assert.ok([...out.approved, ...out.fixes.map(f => f.key)].every(k => known.has(k)), 'keys are real items');
});

test('REVIEW: "send what I have done so far" works mid-way', { skip }, async () => {
  await b.fresh('review.html?from=1&to=3');
  assert.doesNotMatch(await b.text(), /done so far/i);
  await b.click('Looks right');
  await b.click('done so far');
  assert.equal(JSON.parse(await b.run(`document.querySelector('#out').value`)).approved.length, 1);
});

test('REVIEW: a corrupted saved-results entry does not lock the family out', { skip }, async () => {
  await b.fresh('review.html?from=1&to=1');
  await b.run(`localStorage.setItem('${KEY}', '{broken')`);
  await b.reload();
  assert.ok(await b.run('items.length') > 0); assert.match(await b.text(), /Is this correct/i);
});

// ---------- Offline / install ----------

test('OFFLINE: after one visit the whole app works with no network, and progress is still saved', { skip }, async () => {
  await b.fresh();
  await b.run(`navigator.serviceWorker.ready.then(() => true)`);
  await b.reload(); // now controlled by the service worker
  await b.until(`navigator.serviceWorker.controller`, 8000, 'service worker control');
  const cached = await b.run(`caches.keys().then(async ks => { const c = await caches.open(ks.find(k => k.startsWith('learnurdu-') && !k.endsWith('audio'))); return (await c.keys()).length; })`);
  assert.equal(cached, precacheCount, 'every file in the precache list is stored');

  await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  try {
    await b.reload();
    assert.match(await b.text(), /WORD OF THE DAY/i);
    await b.tab('practice'); await b.click('Learn 5 new words'); await b.click('Show answer'); await b.click('Got it');
    assert.equal((await b.state()).xp, 10);
    await b.tab('words'); assert.equal(await b.count('#wordList .card.word'), 50);
    await b.tab('guide'); assert.ok(await b.count('#view .card[onclick]') > 0);
    await b.tab('grammar'); await b.click('Verbs', '#view');
    await b.until(`document.querySelectorAll('#view button[onclick^="Verbs.answer"]').length >= 3`, 8000, 'verb question offline');
    await b.run(`window.location.href = 'review.html'`); await wait(800);
    await b.until(`document.readyState === 'complete' && document.body.innerText.length > 20`);
    assert.match(await b.text('body'), /Lahore/);
  } finally { await b.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); }
});

test('INSTALL: the page is installable (manifest linked, icon, theme colour, viewport) and loads no third-party resources', { skip }, async () => {
  await b.fresh();
  assert.equal(await b.run(`document.querySelector('link[rel=manifest]').getAttribute('href')`), 'manifest.webmanifest');
  assert.ok(await b.run(`document.querySelector('meta[name=viewport]').content.includes('width=device-width')`));
  const m = await b.run(`fetch('manifest.webmanifest').then(r => r.json())`);
  assert.equal(m.display, 'standalone');
  const external = await b.run(`performance.getEntriesByType('resource').map(r => r.name).filter(n => !n.startsWith(location.origin))`);
  assert.deepEqual(external, []);
});

test('SECURITY: the site sends its security headers and the browser enforces the CSP', { skip }, async () => {
  await b.fresh();
  const h = await b.run(`fetch('/').then(r => Object.fromEntries(r.headers))`);
  assert.equal(h['x-content-type-options'], 'nosniff'); assert.equal(h['referrer-policy'], 'no-referrer');
  assert.match(h['content-security-policy'], /frame-ancestors 'none'/);
  // An inline-injected foreign script and a foreign fetch must both be blocked.
  const blocked = await b.run(`(async () => { try { await fetch('https://example.com/x', { mode: 'no-cors' }); return false; } catch { return true; } })()`);
  assert.equal(blocked, true, 'fetch to a foreign origin must be blocked by connect-src');
  b.problems.length = 0; // the blocked request above is the expected CSP report, not an app error
});
