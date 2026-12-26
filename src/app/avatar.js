// Profile settings and picture validation (pure functions, unit tested in tests/avatar.test.mjs).
// Settings live in state.profile, so they sync and export with progress.


const AVATAR_TYPES = {
  jpeg: { exts: ['jpg', 'jpeg'], mime: 'image/jpeg' },
  png:  { exts: ['png'],         mime: 'image/png' },
  gif:  { exts: ['gif'],         mime: 'image/gif' },
  webp: { exts: ['webp'],        mime: 'image/webp' },
};
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_SIZE = 128; // stored picture is a square of this many pixels

// What the file really is, from its first bytes (a renamed .exe or .svg fails here).
export function sniffImageType(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'png';
  if (at(0, 'GIF8')) return 'gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
  return null;
}

// file: { name, type, size }, head: first bytes. Returns { ok: true } or { ok: false, error }.
export function validateAvatar(file, head) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const kind = Object.keys(AVATAR_TYPES).find(k => AVATAR_TYPES[k].exts.includes(ext));
  if (!kind) return { ok: false, error: 'Use a JPG, PNG, GIF or WebP picture.' };
  if (file.type !== AVATAR_TYPES[kind].mime) return { ok: false, error: 'That file is not really a ' + kind.toUpperCase() + ' picture.' };
  if (file.size > AVATAR_MAX_BYTES) return { ok: false, error: 'Picture is over 5 MB.' };
  if (sniffImageType(head) !== kind) return { ok: false, error: 'That file is not really a ' + kind.toUpperCase() + ' picture.' };
  return { ok: true };
}


// ---------- Settings ----------
export const THEMES = { // [brand, brand-edge]
  azure: ['#2b7fff', '#1559d6'], green: ['#58cc02', '#46a302'], purple: ['#8a4fff', '#6a35d1'],
  rose: ['#ff4b8b', '#d12f6a'], teal: ['#00b3a4', '#008a7e'],
};
export const GOALS = [5, 10, 20, 30];
export const FOCUS = { both: 'Urdu and Punjabi', ur: 'Urdu only' };
// Only a small JPEG we made ourselves is accepted: the string goes into an <img src>.
const AVATAR_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,60000}$/;

// Called on load, import and sync, so anything unexpected falls back to a default.
export function cleanProfile(p) {
  p = p || {};
  return {
    name: String(p.name ?? '').trim().slice(0, 30),
    goal: GOALS.includes(+p.goal) ? +p.goal : 10,
    focus: Object.hasOwn(FOCUS, p.focus) ? p.focus : 'both',
    theme: Object.hasOwn(THEMES, p.theme) ? p.theme : 'azure',
    avatar: AVATAR_URL.test(p.avatar) ? p.avatar : '',
  };
}
