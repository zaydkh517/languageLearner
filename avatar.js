// Profile: picture validation + settings (unit tested in tests/avatar.test.mjs) and the
// Profile tab cards. Settings live in state.profile, so they sync and export with progress.

const AVATAR_TYPES = {
  jpeg: { exts: ['jpg', 'jpeg'], mime: 'image/jpeg' },
  png:  { exts: ['png'],         mime: 'image/png' },
  gif:  { exts: ['gif'],         mime: 'image/gif' },
  webp: { exts: ['webp'],        mime: 'image/webp' },
};
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE = 128; // stored picture is a square of this many pixels

// What the file really is, from its first bytes (a renamed .exe or .svg fails here).
function sniffImageType(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'png';
  if (at(0, 'GIF8')) return 'gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
  return null;
}

// file: { name, type, size }, head: first bytes. Returns { ok: true } or { ok: false, error }.
function validateAvatar(file, head) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const kind = Object.keys(AVATAR_TYPES).find(k => AVATAR_TYPES[k].exts.includes(ext));
  if (!kind) return { ok: false, error: 'Use a JPG, PNG, GIF or WebP picture.' };
  if (file.type !== AVATAR_TYPES[kind].mime) return { ok: false, error: 'That file is not really a ' + kind.toUpperCase() + ' picture.' };
  if (file.size > AVATAR_MAX_BYTES) return { ok: false, error: 'Picture is over 5 MB.' };
  if (sniffImageType(head) !== kind) return { ok: false, error: 'That file is not really a ' + kind.toUpperCase() + ' picture.' };
  return { ok: true };
}


// ---------- Settings ----------
const THEMES = { // [brand, brand-edge]
  azure: ['#2b7fff', '#1559d6'], green: ['#58cc02', '#46a302'], purple: ['#8a4fff', '#6a35d1'],
  rose: ['#ff4b8b', '#d12f6a'], teal: ['#00b3a4', '#008a7e'],
};
const GOALS = [5, 10, 20, 30];
const FOCUS = { both: 'Urdu and Punjabi', ur: 'Urdu only' };
// Only a small JPEG we made ourselves is accepted: the string goes into an <img src>.
const AVATAR_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,60000}$/;

// Called on load, import and sync, so anything unexpected falls back to a default.
function cleanProfile(p) {
  p = p || {};
  return {
    name: String(p.name ?? '').trim().slice(0, 30),
    goal: GOALS.includes(+p.goal) ? +p.goal : 10,
    focus: Object.hasOwn(FOCUS, p.focus) ? p.focus : 'both',
    theme: Object.hasOwn(THEMES, p.theme) ? p.theme : 'azure',
    avatar: AVATAR_URL.test(p.avatar) ? p.avatar : '',
  };
}

if (typeof module !== 'undefined') module.exports = { validateAvatar, sniffImageType, cleanProfile };

// ---------- Browser part ----------
if (typeof document !== 'undefined') {
  window.applyProfile = function () {
    const [brand, edge] = THEMES[state.profile.theme];
    document.documentElement.style.setProperty('--brand', brand);
    document.documentElement.style.setProperty('--brand-edge', edge);
    document.body.dataset.focus = state.profile.focus;
  };

  window.setProfile = function (key, value) {
    state.profile = cleanProfile({ ...state.profile, [key]: value });
    save();
    showTab('profile');
  };

  // Centre-crop to a small square JPEG. Re-encoding also strips anything odd in the file.
  async function shrinkAvatar(file) {
    const bmp = await createImageBitmap(file);
    const side = Math.min(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR_SIZE;
    canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  window.setAvatar = async function (file) {
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const check = validateAvatar(file, head);
    sync.msg = check.ok ? '' : check.error;
    if (!check.ok) return showTab('profile');
    try { setProfile('avatar', await shrinkAvatar(file)); }
    catch { sync.msg = 'Could not read that picture.'; showTab('profile'); }
  };

  // ----- Profile tab cards -----
  const pick = (id, current, options, onchange) =>
    `<select id="${id}" onchange="${onchange}">${options.map(([v, label]) =>
      `<option value="${v}" ${String(v) === String(current) ? 'selected' : ''}>${label}</option>`).join('')}</select>`;

  window.profileCardHtml = function () {
    const p = state.profile;
    const img = p.avatar ? `<img class="avatar" src="${p.avatar}" alt="Your profile picture">` : `<div class="avatar">${escapeText((p.name[0] || '?').toUpperCase())}</div>`;
    const picture = getAuth()
      ? `<label class="btn grey">${p.avatar ? 'Change picture' : 'Add picture'}
           <input type="file" hidden accept=".jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp" onchange="setAvatar(this.files[0])">
         </label>${p.avatar ? '<button class="btn grey" onclick="setProfile(\'avatar\', \'\')">Remove</button>' : ''}`
      : '<span class="note">Sign in below to add a picture.</span>';
    const swatches = Object.entries(THEMES).map(([k, [c]]) =>
      `<button class="swatch ${k === p.theme ? 'on' : ''}" style="background:${c}" aria-label="${k} theme" onclick="setProfile('theme', '${k}')"></button>`).join('');
    return `<div class="card">
      <div class="avatar-row">${img}<h2>${p.name ? 'Hi, ' + escapeText(p.name) : 'Your profile'}</h2></div>
      <div class="avatar-row">${picture}</div>
      <p class="note">Display name</p>
      <input id="profName" maxlength="30" placeholder="Your name" value="${escapeText(p.name)}" onchange="setProfile('name', this.value)">
      <p class="note">Daily goal (cards a day)</p>
      ${pick('profGoal', p.goal, GOALS.map(g => [g, g]), "setProfile('goal', this.value)")}
      <p class="note">Languages shown</p>
      ${pick('profFocus', p.focus, Object.entries(FOCUS), "setProfile('focus', this.value)")}
      <p class="note">Colour</p>
      <div class="avatar-row">${swatches}</div>
    </div>`;
  };

  // Review count, accuracy, best streak, and the five most-missed words.
  window.statsCardHtml = function () {
    const cards = Object.entries(state.cards);
    const right = cards.reduce((n, [, c]) => n + c.right, 0), wrong = cards.reduce((n, [, c]) => n + c.wrong, 0);
    const rows = [['Reviews', right + wrong], ['Accuracy', right + wrong ? Math.round(right / (right + wrong) * 100) + '%' : '–'], ['Best streak', state.best + ' days']];
    const weak = cards.filter(([, c]) => c.wrong).sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 5)
      .map(([id, c]) => [words.find(w => w.id === id), c.wrong]).filter(([w]) => w);
    return `<div class="card"><b>Stats</b>
      <div class="levels">${rows.map(([l, v]) => `<div><b>${v}</b><span class="note">${l}</span></div>`).join('')}</div>
      ${weak.length ? `<p class="note">Most missed</p>` + weak.map(([w, n]) => `<div class="tr">${escapeText(w.en)} · ${escapeText(w.urTr)} · missed ${n}×</div>`).join('') : ''}
    </div>`;
  };

  window.badgesCardHtml = function () {
    const lv = levelCounts(), started = pool().length - lv.new;
    const badges = [
      ['3-day streak', state.best >= 3], ['7-day streak', state.best >= 7], ['30-day streak', state.best >= 30],
      ['First word mastered', lv.mastered >= 1], ['100 words started', started >= 100], ['500 XP', state.xp >= 500],
    ];
    return `<div class="card"><b>Badges</b><div class="badges">${badges.map(([n, got]) =>
      `<span class="pill ${got ? 'ok' : ''}">${got ? '★ ' : ''}${n}</span>`).join('')}</div></div>`;
  };
}
