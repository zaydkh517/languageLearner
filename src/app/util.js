// Small helpers shared by every screen: random picks, HTML escaping, pills, icons.

export const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;

export const slug = s => s.replace(' ', '-');
export const posPill = pos => `<span class="pill pos-${pos}">${pos}</span>`;
export const levelPill = level => `<span class="pill lvl-${slug(level)}">${level}</span>`;
export const typePill = type => `<span class="pill type-${type}">${type}</span>`;
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = arr => arr.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(p => p[1]);

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A finite number of at least 0, else 0. For untrusted values: Infinity and NaN would be saved as null.
export const count = v => (Number.isFinite(+v) && +v > 0 ? +v : 0);
