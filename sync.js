// Cloud sync through Supabase (free tier). No SDK: plain fetch calls.
// Sign in with an emailed 6-digit code, then progress is merged between devices.
// The key below is a "publishable" key: it is meant to be public. The database's
// row-level security (see docs/sync.md) is what keeps each user's row private.

const SUPABASE_URL = 'https://qbtauoqmiepqkgiexuyl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_IwQWJm26NOkFBJR9YsBv5w_7zsbUlfh';
const AUTH_KEY = 'learnurdu-auth'; // kept apart from progress so it is never uploaded
const SYNC_DELAY = 4000;           // wait this long after the last change before syncing

const sync = { step: 'email', email: '', msg: '', busy: false, timer: null };

const getAuth = () => { try { return JSON.parse(localStorage.getItem(AUTH_KEY)); } catch { return null; } };

async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const res = await fetch(SUPABASE_URL + path, {
    method,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json',
               Authorization: 'Bearer ' + (token || SUPABASE_KEY), ...headers },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.msg || data?.message || data?.error_description || 'Error ' + res.status);
  return data;
}

function saveSession(r) {
  localStorage.setItem(AUTH_KEY, JSON.stringify({
    access: r.access_token, refresh: r.refresh_token,
    expires: Date.now() + (r.expires_in - 60) * 1000,
    userId: r.user.id, email: r.user.email,
  }));
}

// A valid access token, refreshing it if it has expired.
async function accessToken() {
  const auth = getAuth();
  if (!auth) throw new Error('Not signed in');
  if (Date.now() < auth.expires) return auth.access;
  saveSession(await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: auth.refresh } }));
  return getAuth().access;
}

// ---------- Merge ----------

// Per card, keep the copy with more answers. Everything else comes from the newer
// state. shortcut: verb-challenge progress is not merged per item, newest copy wins.
function mergeStates(a, b) {
  const [newer, older] = a.updated >= b.updated ? [a, b] : [b, a];
  const cards = {};
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const x = newer.cards[id], y = older.cards[id];
    cards[id] = !y || (x && x.right + x.wrong >= y.right + y.wrong) ? x : y;
  }
  return { ...newer, cards, xp: Math.max(a.xp, b.xp), updated: newer.updated };
}

// ---------- Sync ----------

async function syncNow() {
  if (sync.busy || !getAuth() || !words.length) return; // words: sanitizing needs them
  sync.busy = true; sync.msg = 'Syncing…'; refreshSyncCard();
  try {
    const token = await accessToken();
    const rows = await api('/rest/v1/progress?select=data', { token });
    if (rows.length) state = mergeStates(state, sanitizeState(rows[0].data));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); // not save(): that would re-trigger sync
    await api('/rest/v1/progress?on_conflict=user_id', {
      method: 'POST', token, headers: { Prefer: 'resolution=merge-duplicates' },
      body: { user_id: getAuth().userId, data: state, updated_at: new Date().toISOString() },
    });
    sync.msg = 'Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch (e) {
    sync.msg = 'Sync failed: ' + e.message;
  }
  sync.busy = false;
  refreshSyncCard();
}

// Called by save(): sync a few seconds after the last change.
function scheduleSync() {
  if (!getAuth()) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(syncNow, SYNC_DELAY);
}

// ---------- Sign in ----------

async function sendCode() {
  const email = document.querySelector('#syncEmail').value.trim();
  if (!email) return;
  sync.email = email;
  try {
    await api('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } });
    sync.step = 'code'; sync.msg = 'Code sent to ' + email;
  } catch (e) { sync.msg = e.message; }
  showTab('profile');
}

async function verifyCode() {
  const token = document.querySelector('#syncCode').value.trim();
  try {
    saveSession(await api('/auth/v1/verify', { method: 'POST', body: { type: 'email', email: sync.email, token } }));
    sync.step = 'email'; sync.msg = '';
    showTab('profile');
    syncNow();
  } catch (e) { sync.msg = e.message; showTab('profile'); }
}

function signOut() {
  localStorage.removeItem(AUTH_KEY);
  sync.step = 'email'; sync.msg = '';
  showTab('profile');
}

// ---------- Profile card ----------

const escapeText = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function syncCardHtml() {
  const auth = getAuth();
  const msg = sync.msg ? `<p class="note" id="syncMsg">${escapeText(sync.msg)}</p>` : '<p id="syncMsg"></p>';
  let body;
  if (auth) {
    body = `<p class="note">Signed in as ${escapeText(auth.email)}. Progress syncs by itself.</p>
      <button class="btn" onclick="syncNow()">Sync now</button>
      <button class="btn grey" onclick="signOut()">Sign out</button>`;
  } else if (sync.step === 'code') {
    body = `<input id="syncCode" inputmode="numeric" autocomplete="one-time-code" placeholder="Code from the email">
      <button class="btn" onclick="verifyCode()">Verify</button>
      <button class="btn grey" onclick="sync.step = 'email'; showTab('profile')">Use another email</button>`;
  } else {
    body = `<p class="note">Sign in on each device to keep progress the same everywhere.</p>
      <input id="syncEmail" type="email" autocomplete="email" placeholder="Email" value="${escapeText(sync.email)}">
      <button class="btn" onclick="sendCode()">Email me a code</button>`;
  }
  return `<div class="card"><b>Sync across devices</b>${body}${msg}</div>`;
}

function refreshSyncCard() {
  const el = document.querySelector('#syncMsg');
  if (el) el.textContent = sync.msg;
}
