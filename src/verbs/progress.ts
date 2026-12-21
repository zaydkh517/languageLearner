// Per-pattern, per-verb and per-mode tracking. Mastery is judged on each pattern's own recent
// answers, never on overall accuracy, so a strong pattern cannot hide a weak one.
import { LEVEL_ORDER } from './generator.ts';
import type { Level, Progress, Question, Stat } from './types.ts';

export type Mastery = 'new' | 'needs work' | 'learning' | 'mastered';

const WINDOW = 10; // how many recent answers count toward mastery

export const emptyProgress = (): Progress =>
  ({ level: 'beginner', patterns: {}, verbs: {}, modes: {}, confusions: {} });

function bump(map: Record<string, Stat>, key: string, ok: boolean) {
  const s = (map[key] ??= { right: 0, wrong: 0, recent: '' });
  if (ok) s.right++; else s.wrong++;
  s.recent = (s.recent + (ok ? '1' : '0')).slice(-WINDOW);
}

/** `picked` is the option the learner chose. A wrong pick of another pattern is remembered as a confusion. */
export function record(p: Progress, q: Question, picked: number) {
  const ok = picked === q.correct;
  bump(p.patterns, q.pattern, ok);
  bump(p.verbs, q.verb, ok);
  bump(p.modes, q.mode, ok);
  if (!ok) {
    const other = q.options[picked].pattern;
    const key = `${q.pattern}>${other === q.pattern ? 'subject' : other}`; // same pattern, wrong subject = agreement slip
    p.confusions[key] = (p.confusions[key] ?? 0) + 1;
  }
}

export function masteryOf(s: Stat | undefined): Mastery {
  if (!s || s.recent.length < 3) return s ? 'learning' : 'new';
  const right = [...s.recent].filter(c => c === '1').length;
  const accuracy = right / s.recent.length;
  if (s.recent.length >= WINDOW && accuracy >= 0.9) return 'mastered';
  if (accuracy < 0.6) return 'needs work';
  return 'learning';
}

/** How often to ask a pattern: weak ones most, mastered ones least. */
export const weightFor = (p: Progress) => (id: string) =>
  ({ new: 2, 'needs work': 4, learning: 2, mastered: 0.5 })[masteryOf(p.patterns[id])];

/** Pairs picked wrongly at least twice, most frequent first. */
export function repeatedMistakes(p: Progress) {
  return Object.entries(p.confusions).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
}

// ---- Saved state comes from localStorage or an imported backup file: never trust its shape. ----

const ID = /^[a-z_]{1,40}$/;
const num = (v: unknown) => Math.max(0, Math.trunc(Number(v)) || 0);

function cleanStats(raw: unknown): Record<string, Stat> {
  const out: Record<string, Stat> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, Record<string, unknown>>)) {
    if (!ID.test(k) || !v) continue;
    const recent = typeof v.recent === 'string' ? v.recent.replace(/[^01]/g, '').slice(-WINDOW) : '';
    out[k] = { right: num(v.right), wrong: num(v.wrong), recent };
  }
  return out;
}

export function sanitize(raw: unknown): Progress {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const confusions: Record<string, number> = {};
  if (r.confusions && typeof r.confusions === 'object') {
    for (const [k, v] of Object.entries(r.confusions as Record<string, unknown>)) {
      if (/^[a-z_]{1,40}>[a-z_]{1,40}$/.test(k)) confusions[k] = num(v);
    }
  }
  return {
    level: LEVEL_ORDER.includes(r.level as Level) ? (r.level as Level) : 'beginner',
    patterns: cleanStats(r.patterns), verbs: cleanStats(r.verbs), modes: cleanStats(r.modes), confusions,
  };
}
