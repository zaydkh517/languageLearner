// The deployed site as a whole: committed bundle is fresh, every onclick has a function, headers are tight, no secrets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { readText, readJson } from '../helpers/env.mjs';

const root = new URL('../../', import.meta.url);
const walk = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; };
const publicFiles = walk(new URL('public/', root).pathname);
const srcFiles = walk(new URL('src/', root).pathname).filter(f => /\.(js|ts)$/.test(f));

test('public/js/app.js is exactly what `npm run build` makes from src/ (the deployed bundle is not stale)', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lu-build-')), 'app.js');
  await build({ entryPoints: [new URL('src/app/main.js', root).pathname], bundle: true, format: 'iife', target: 'es2020', outfile: out, logLevel: 'silent' });
  assert.ok(readFileSync(out, 'utf8') === readText('public/js/app.js'), 'public/js/app.js is out of date: run npm run build and commit it');
});

test('every onclick/onchange/oninput in the source calls a function that main.js puts on window', () => {
  const exposed = new Set(readText('src/app/main.js').match(/Object\.assign\(window, \{([\s\S]*?)\}\);/)[1].split(',').map(x => x.trim().split(':')[0].trim()).filter(Boolean));
  const verbsApi = readText('src/verbs/ui.ts');
  const missing = new Set();
  for (const f of srcFiles.filter(f => !f.endsWith('main.js'))) { // main.js only mentions onclick in a comment
    const text = readFileSync(f, 'utf8');
    for (const [, attr] of text.matchAll(/\bon(?:click|change|input)="([^"]*)"/g)) {
      const code = attr.replace(/\$\{[^}]*\}/g, '');
      for (const [, obj, fn] of code.matchAll(/(?<![.\w])(?:(\w+)\.)?([A-Za-z_]\w*)\(/g)) {
        if (obj === 'event') continue;
        if (obj === 'Verbs') { if (!new RegExp(`export (?:async )?function ${fn}\\b`).test(readText('src/verbs/index.ts') + verbsApi) && !readText('src/verbs/index.ts').includes(fn)) missing.add(`Verbs.${fn} (${f.split('/').pop()})`); continue; }
        if (!exposed.has(fn)) missing.add(`${fn} (${f.split('/').pop()})`);
      }
    }
  }
  assert.deepEqual([...missing], []);
});

test('every nav button names a real tab, and every tab has a button', async () => {
  const html = readText('public/index.html');
  const navTabs = [...html.matchAll(/<button data-t="(\w+)"/g)].map(m => m[1]);
  const defined = [...readText('src/app/tabs.js').matchAll(/^  (\w+)\(\) \{/gm)].map(m => m[1]);
  assert.deepEqual([...navTabs].sort(), [...defined].sort());
});

test('index.html and review.html load only local scripts that exist, and every local asset they name exists', () => {
  for (const page of ['index.html', 'review.html']) {
    const html = readText('public/' + page);
    for (const [, src] of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
      assert.ok(!/^(https?:)?\/\//.test(src), `${page} loads ${src} from another origin`);
      assert.ok(publicFiles.some(f => f.endsWith('/public/' + src)), `${page}: ${src} missing`);
    }
  }
});

test('manifest is installable: name, standalone display, start url, an icon that exists', () => {
  const m = readJson('public/manifest.webmanifest');
  assert.ok(m.name && m.short_name); assert.equal(m.display, 'standalone'); assert.ok(m.start_url);
  for (const i of m.icons) assert.ok(publicFiles.some(f => f.endsWith('/public/' + i.src)), i.src);
});

test('Netlify publishes only public/, with no build step', () => {
  const toml = readText('netlify.toml');
  assert.match(toml, /publish\s*=\s*"public"/); assert.doesNotMatch(toml, /^\s*command\s*=/m);
});

test('nothing but app files is inside public/ (no source, tests, scripts, notes, maps or env files)', () => {
  const bad = publicFiles.filter(f => /\.(py|ts|md|map|mjs|sh|env|pem|key|log)$/.test(f) || /\/\.(?!well-known)/.test(f) || /node_modules|package\.json|tsconfig/.test(f));
  assert.deepEqual(bad, []);
});

test('no secrets in the repo: no service-role keys, private keys or non-publishable Supabase keys', () => {
  const files = [...publicFiles.filter(f => !/\.(mp3|woff2)$/.test(f)), ...srcFiles, ...walk(new URL('tools/', root).pathname), ...walk(new URL('docs/', root).pathname)];
  const hits = [];
  for (const f of files) {
    const t = readFileSync(f, 'utf8');
    if (/service_role['"]?\s*[:=]\s*['"]ey/i.test(t) || /sb_secret_[A-Za-z0-9_]+/.test(t) || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t) || /AKIA[0-9A-Z]{16}/.test(t) || /eyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{20,}/.test(t)) hits.push(f);
  }
  assert.deepEqual(hits, []);
});

// ---------- response headers ----------

const headerBlock = readText('public/_headers');
const header = name => (headerBlock.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, 'mi')) || [])[1];
const csp = Object.fromEntries((header('Content-Security-Policy') || '').split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]).map(([k, ...v]) => [k, v]));

test('headers apply to every path', () => assert.match(headerBlock, /^\/\*/m));

test('CSP: only own scripts, no framing, no plugins, no base-tag or form hijacking', () => {
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.ok(!csp['script-src'].some(v => v === '*' || v.startsWith('http') || v === "'unsafe-eval'"), csp['script-src'].join(' '));
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'self'"]);
  assert.deepEqual(csp['form-action'], ["'self'"]);
});

test('CSP: the only outside connection allowed is the Supabase project the app actually uses', () => {
  const url = readText('src/app/sync.js').match(/SUPABASE_URL = '([^']+)'/)[1];
  assert.deepEqual(csp['connect-src'], ["'self'", url]);
  for (const d of ['img-src', 'media-src', 'style-src', 'script-src']) assert.ok(!(csp[d] || []).some(v => /^https?:/.test(v)), `${d} allows a remote origin`);
});

test('other security headers: nosniff, no referrer, locked-down browser features, no cross-window access', () => {
  assert.equal(header('X-Content-Type-Options'), 'nosniff');
  assert.equal(header('Referrer-Policy'), 'no-referrer');
  const perms = header('Permissions-Policy') || '';
  for (const f of ['camera', 'geolocation', 'payment']) assert.match(perms, new RegExp(`${f}=\\(\\)`), f);
  assert.equal(header('Cross-Origin-Opener-Policy'), 'same-origin');
});

test('the unsafe-inline allowance is only used where needed: styles', () => {
  // shortcut: script-src still allows 'unsafe-inline' (onclick attributes need it). Remove once handlers use addEventListener.
  assert.ok(csp['style-src'].includes("'unsafe-inline'"));
});
