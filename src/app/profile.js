// Profile tab: theme, goal, picture, stats and badges. Settings are saved in state.profile.

import { AVATAR_SIZE, FOCUS, GOALS, THEMES, cleanProfile, validateAvatar } from './avatar.js';
import { levelCounts, pool } from './mastery.js';
import { showTab } from './render.js';
import { save, state, words } from './store.js';
import { escapeText, getAuth, sync } from './sync.js';

export function applyProfile() {
  const [brand, edge] = THEMES[state.profile.theme];
  document.documentElement.style.setProperty('--brand', brand);
  document.documentElement.style.setProperty('--brand-edge', edge);
  document.body.dataset.focus = state.profile.focus;
}

export function setProfile(key, value) {
  state.profile = cleanProfile({ ...state.profile, [key]: value });
  save();
  showTab('profile');
}

// Centre-crop to a small square JPEG. Re-encoding also strips anything odd in the file.
async function shrinkAvatar(file) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVATAR_SIZE;
  canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function setAvatar(file) {
  if (!file) return;
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const check = validateAvatar(file, head);
  sync.msg = check.ok ? '' : check.error;
  if (!check.ok) return showTab('profile');
  try { setProfile('avatar', await shrinkAvatar(file)); }
  catch { sync.msg = 'Could not read that picture.'; showTab('profile'); }
}

// ---------- Profile tab cards ----------
const selectHtml = (id, current, options, onchange) =>
  `<select id="${id}" onchange="${onchange}">${options.map(([v, label]) =>
    `<option value="${v}" ${String(v) === String(current) ? 'selected' : ''}>${label}</option>`).join('')}</select>`;

export function profileCardHtml() {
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
    ${selectHtml('profGoal', p.goal, GOALS.map(g => [g, g]), "setProfile('goal', this.value)")}
    <p class="note">Languages shown</p>
    ${selectHtml('profFocus', p.focus, Object.entries(FOCUS), "setProfile('focus', this.value)")}
    <p class="note">Colour</p>
    <div class="avatar-row">${swatches}</div>
  </div>`;
}

// Review count, accuracy, best streak, and the five most-missed words.
export function statsCardHtml() {
  const cards = Object.entries(state.cards);
  const right = cards.reduce((n, [, c]) => n + c.right, 0), wrong = cards.reduce((n, [, c]) => n + c.wrong, 0);
  const rows = [['Reviews', right + wrong], ['Accuracy', right + wrong ? Math.round(right / (right + wrong) * 100) + '%' : '–'], ['Best streak', state.best + ' days']];
  const weak = cards.filter(([, c]) => c.wrong).sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 5)
    .map(([id, c]) => [words.find(w => w.id === id), c.wrong]).filter(([w]) => w);
  return `<div class="card"><b>Stats</b>
    <div class="levels">${rows.map(([l, v]) => `<div><b>${v}</b><span class="note">${l}</span></div>`).join('')}</div>
    ${weak.length ? `<p class="note">Most missed</p>` + weak.map(([w, n]) => `<div class="tr">${escapeText(w.en)} · ${escapeText(w.urTr)} · missed ${n}×</div>`).join('') : ''}
  </div>`;
}

export function badgesCardHtml() {
  const lv = levelCounts(), started = pool().length - lv.new;
  const badges = [
    ['3-day streak', state.best >= 3], ['7-day streak', state.best >= 7], ['30-day streak', state.best >= 30],
    ['First word mastered', lv.mastered >= 1], ['100 words started', started >= 100], ['500 XP', state.xp >= 500],
  ];
  return `<div class="card"><b>Badges</b><div class="badges">${badges.map(([n, got]) =>
    `<span class="pill ${got ? 'ok' : ''}">${got ? '★ ' : ''}${n}</span>`).join('')}</div></div>`;
}
