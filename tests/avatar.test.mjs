// Run: node --test tests/avatar.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { validateAvatar, sniffImageType } = createRequire(import.meta.url)('../avatar.js');

const JPEG = [0xff, 0xd8, 0xff, 0xe0], PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const GIF = [...'GIF89a'].map(c => c.charCodeAt(0));
const WEBP = [...'RIFF\0\0\0\0WEBP'].map(c => c.charCodeAt(0));
const check = (name, type, bytes, size = 1000) => validateAvatar({ name, type, size }, Uint8Array.from(bytes));

test('accepts jpeg, jpg, png, gif, webp', () => {
  assert.ok(check('me.jpeg', 'image/jpeg', JPEG).ok);
  assert.ok(check('ME.JPG', 'image/jpeg', JPEG).ok);
  assert.ok(check('me.png', 'image/png', PNG).ok);
  assert.ok(check('me.gif', 'image/gif', GIF).ok);
  assert.ok(check('me.webp', 'image/webp', WEBP).ok);
});

test('rejects other extensions', () => {
  for (const name of ['me.svg', 'me.pdf', 'me.exe', 'me.bmp', 'me.heic', 'me', 'me.png.exe'])
    assert.equal(check(name, 'image/png', PNG).ok, false, name);
});

test('rejects a wrong MIME type', () => {
  assert.equal(check('me.png', 'text/html', PNG).ok, false);
  assert.equal(check('me.png', 'image/jpeg', PNG).ok, false);
});

test('rejects a renamed non-image (bytes do not match)', () => {
  assert.equal(check('me.png', 'image/png', [...'<svg onload=x>'].map(c => c.charCodeAt(0))).ok, false);
  assert.equal(check('me.jpg', 'image/jpeg', PNG).ok, false);
  assert.equal(sniffImageType(Uint8Array.from([])), null);
});

test('rejects files over 5 MB', () => {
  assert.equal(check('me.jpg', 'image/jpeg', JPEG, 5 * 1024 * 1024 + 1).ok, false);
});

const { cleanProfile } = createRequire(import.meta.url)('../avatar.js');

test('cleanProfile falls back to defaults for junk', () => {
  const d = { name: '', goal: 10, focus: 'both', theme: 'azure', avatar: '' };
  assert.deepEqual(cleanProfile(undefined), d);
  assert.deepEqual(cleanProfile({ goal: 999, focus: 'x', theme: 'constructor', avatar: 'javascript:alert(1)' }), d);
  assert.equal(cleanProfile({ avatar: 'data:image/jpeg;base64,"onerror=alert(1)' }).avatar, '');
  assert.equal(cleanProfile({ name: 'a'.repeat(99) }).name.length, 30);
});

test('cleanProfile keeps valid values', () => {
  const ok = { name: 'Zayd', goal: 20, focus: 'ur', theme: 'rose', avatar: 'data:image/jpeg;base64,/9j/4AAQ' };
  assert.deepEqual(cleanProfile(ok), ok);
});
