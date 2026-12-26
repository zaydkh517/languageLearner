// The "Verbs" mode of the Grammar tab. src/app/main.js hands in what it owns (saved state, XP, the word-chip renderer).
import { LEVEL_ORDER, Pool, makeQuestion } from './generator.ts';
import { masteryOf, record, repeatedMistakes, sanitize, weightFor } from './progress.ts';
import type { IdentifySub, Level, Mode, Progress, Question, VerbData } from './types.ts';

export interface Host {
  progress(): Progress;           // the saved progress object (mutated in place)
  save(): void;
  addXp(n: number): void;
  chipsHtml(tokens: unknown[], opts?: { showPos?: boolean }): string;
  rerender(): void;               // redraw the Grammar tab
  cheer(text: string): void;      // little "+5 XP" animation
  buzz(ms: number): void;
  speakBtn(name: string): string; // 🔊 button for an audio file, or '' if it doesn't exist
}

let host: Host;
let pool: Pool | null = null;
let loadState: 'idle' | 'loading' | 'failed' = 'idle';
let mode: Mode = 'scenario';
let sub: IdentifySub = 'meaning';
let q: Question | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const MODES: [Mode, string][] = [['scenario', 'English → Urdu'], ['identify', 'Urdu → meaning'], ['target', 'Build a pattern']];

export function init(h: Host) { host = h; }

async function load() {
  loadState = 'loading';
  try {
    const [verbs, patterns, forms, scenarios] = await Promise.all(
      ['verbs', 'patterns', 'forms', 'scenarios'].map(n => fetch(`data/verbs/${n}.json`).then(r => r.json())));
    pool = new Pool({ verbs, patterns, forms, scenarios } as VerbData);
    loadState = 'idle';
  } catch { loadState = 'failed'; }
  host.rerender();
}

function nextQuestion() {
  const p = host.progress();
  q = makeQuestion(pool!, { mode, sub, level: p.level, rng: Math.random, weight: weightFor(p) });
}

// ---- actions called from onclick ----
export const setMode = (m: Mode) => { mode = m; q = null; host.rerender(); };
export const setSub = (s: IdentifySub) => { sub = s; q = null; host.rerender(); };
export const setLevel = (l: Level) => { host.progress().level = l; host.save(); q = null; host.rerender(); };
export const next = () => { q = null; host.rerender(); };

export function answer(i: number) {
  if (!q || q.answer !== null) return;
  q.answer = i;
  record(host.progress(), q, i);
  const ok = i === q.correct;
  if (ok) host.addXp(5); else host.buzz(40);
  host.save();
  host.rerender();
  if (ok) host.cheer('+5 XP');
}

// ---- drawing ----
export function render(): string {
  if (!pool) {
    if (loadState === 'idle') load();
    return loadState === 'failed' ? '<p class="note">Could not load the verb data.</p>' : '<p class="note">Loading…</p>';
  }
  const p = host.progress();
  if (!q) nextQuestion();
  return `
    <div class="row verb-filters">
      ${select('Verbs.setMode(this.value)', MODES.map(([m, label]) => [m, label, m === mode]))}
      ${select('Verbs.setLevel(this.value)', LEVEL_ORDER.map(l => [l, l, l === p.level]))}
      ${mode === 'identify' ? select('Verbs.setSub(this.value)', [['meaning', 'Meaning', sub === 'meaning'], ['grammar', 'Grammar form', sub === 'grammar']]) : ''}
    </div>
    ${q ? questionHtml(q) : '<p class="note">No question available at this level.</p>'}
    ${progressHtml(p)}`;
}

// Compact dropdown; options are [value, label, selected]
const select = (onchange: string, opts: [string, string, boolean][]) =>
  `<select onchange="${onchange}">${opts.map(([v, l, on]) => `<option value="${v}"${on ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

// The correct sentence's audio file (made by tools/make_audio.py).
const say = (q: Question) => host.speakBtn(`v-${q.verb}-${q.pattern}-${q.subject}`);

function questionHtml(q: Question): string {
  const done = q.answer !== null;
  const showsUrdu = q.mode !== 'identify';
  const options = q.options.map((o, i) => {
    const style = done && i === q.correct ? '' : done && i === q.answer ? 'red' : 'grey';
    const body = showsUrdu ? `<span class="ur-opt">${esc(o.label)}</span><br><small>${esc(o.sub ?? '')}</small>` : esc(o.label);
    return `<button class="btn ${style}" ${done ? 'disabled' : ''} onclick="Verbs.answer(${i})">${body}</button>`;
  }).join('');

  const ok = done && q.answer === q.correct;
  const pattern = pool!.patterns.get(q.pattern)!;
  let feedback = '';
  if (done) {
    const picked = q.options[q.answer!];
    const tempting = ok ? q.options.find((_, i) => i !== q.correct && pattern.near.includes(q.options[i].pattern)) : picked;
    const wrongList = q.options.map((o, i) => ({ o, i })).filter(x => x.i !== q.correct).map(({ o }) =>
      `<li>${q.mode === 'identify' && q.sub === 'grammar' ? '' : `<b>${esc(o.label)}</b> `}means "${esc(o.meaning)}". ${esc(o.why)}</li>`).join('');
    feedback = `
      <div class="card ${ok ? 'right' : 'wrong'}">
        <h3>${ok ? 'Correct! +5 XP' : 'Not quite'}</h3>
        ${host.chipsHtml(q.tokens)}
        <p><b>${esc(pattern.name)}</b> (${[pattern.tense, pattern.aspect, pattern.mood].filter(Boolean).join(' · ')}): ${esc(pattern.short)}</p>
        <p class="tr">${esc(q.english)} ${say(q)}</p>
        ${tempting ? `<p>Easy to mix up with: <b>${esc(pool!.patterns.get(tempting.pattern)!.name)}</b>. ${esc(tempting.why)}</p>` : ''}
        <details><summary>The other options</summary><ul>${wrongList}</ul></details>
      </div>
      <button class="btn" onclick="Verbs.next()">Next</button>`;
  }

  const shown = q.shown
    ? `<div class="ur" dir="rtl">${esc(q.shown.map(t => t[0]).join(' '))}</div><div class="tr">${esc(q.shown.map(t => t[1]).join(' '))} ${say(q)}</div>` : '';
  return `<div class="card">${shown}<h3>${esc(q.prompt)}</h3></div>${options}${feedback}`;
}

function progressHtml(p: Progress): string {
  const rows = pool!.enabled(p.level).map(pt => {
    const s = p.patterns[pt.id];
    const total = s ? s.right + s.wrong : 0;
    return `<tr><td>${esc(pt.name)}</td><td>${s ? `${s.right}/${total}` : '–'}</td><td>${masteryOf(s)}</td></tr>`;
  }).join('');
  const weak = pool!.enabled(p.level).filter(pt => masteryOf(p.patterns[pt.id]) === 'needs work').map(pt => esc(pt.name));
  const mistakes = repeatedMistakes(p).map(([k, n]) => {
    const [a, b] = k.split('>');
    const name = (id: string) => id === 'subject' ? 'the wrong subject' : esc(pool!.patterns.get(id)?.name ?? id);
    return `<li>${name(a)} mixed up with ${name(b)} (${n}×)</li>`;
  }).join('');
  const byVerb = pool!.data.verbs.filter(v => p.verbs[v.id]).map(v => `${esc(v.tr)} ${p.verbs[v.id].right}/${p.verbs[v.id].right + p.verbs[v.id].wrong}`).join(' · ');
  return `
    <div class="card">
      <b>Your patterns</b>
      <table class="mini">${rows}</table>
      ${weak.length ? `<p>Needs revision: ${weak.join(', ')}</p>` : ''}
      ${mistakes ? `<p>Repeated mistakes:</p><ul>${mistakes}</ul>` : ''}
      ${byVerb ? `<p class="note">By verb: ${byVerb}</p>` : ''}
    </div>`;
}

export { sanitize };
