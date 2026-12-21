// Builds questions from the hand-written forms. Nothing is conjugated here: every sentence
// shown comes straight from forms.json, so a wrong ending can only come from the data.
import type { Form, IdentifySub, Level, Mode, Option, Pattern, Question, Token, VerbData } from './types.ts';

export type Rng = () => number;

export const LEVEL_ORDER: Level[] = ['beginner', 'intermediate', 'advanced'];

const pick = <T>(items: T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const textOf = (tokens: Token[]) => ({
  ur: tokens.map(t => t[0]).join(' '),
  tr: tokens.map(t => t[1]).join(' '),
});

/** Lookup tables built once from the data. */
export class Pool {
  private byKey = new Map<string, Form>();
  patterns = new Map<string, Pattern>();
  data: VerbData; // (written out, not "public data" in the constructor: node's built-in TS support rejects that)
  constructor(data: VerbData) {
    this.data = data;
    for (const f of data.forms) this.byKey.set(`${f.verb}|${f.pattern}|${f.subject}`, f);
    for (const p of data.patterns) this.patterns.set(p.id, p);
  }
  form(verb: string, pattern: string, subject: string) { return this.byKey.get(`${verb}|${pattern}|${subject}`); }
  /** Patterns the learner has unlocked: this level and every easier one. */
  enabled(level: Level): Pattern[] {
    const max = LEVEL_ORDER.indexOf(level);
    return this.data.patterns.filter(p => LEVEL_ORDER.indexOf(p.level) <= max);
  }
}

/** The English scenario for one form, e.g. "Yesterday, he went." */
export function english(pool: Pool, verbId: string, subject: string, pattern: string, rng: Rng): string {
  const verb = pool.data.verbs.find(v => v.id === verbId)!;
  const s = pool.data.scenarios.subjects[subject];
  const template = pick(pool.data.scenarios.templates[pattern], rng);
  const fields: Record<string, string> = {
    S: s.en, s: s.lower, be: s.be, was: s.was, have: s.have, addr: s.addr ?? '',
    base: verb.eng.base, ing: verb.eng.ing, past: verb.eng.past, pp: verb.eng.pp,
    hab: s.third ? verb.eng.third : verb.eng.base,
    O: verb.object ? ' ' + verb.object.en : '',
  };
  return template.replace(/\{(\w+)\}/g, (_, k: string) => fields[k]);
}

export interface MakeOptions {
  mode: Mode; sub: IdentifySub; level: Level; rng: Rng;
  /** Higher = asked more often. Lets the app drill the patterns the learner keeps missing. */
  weight?: (patternId: string) => number;
}

function weightedPick(patterns: Pattern[], weight: (id: string) => number, rng: Rng): Pattern {
  const weights = patterns.map(p => weight(p.id));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < patterns.length; i++) { r -= weights[i]; if (r <= 0) return patterns[i]; }
  return patterns[patterns.length - 1];
}

/** Returns null only if the data cannot supply a question at this level. */
export function makeQuestion(pool: Pool, o: MakeOptions): Question | null {
  const enabled = pool.enabled(o.level);
  const subjects = Object.keys(pool.data.scenarios.subjects);
  for (let attempt = 0; attempt < 60; attempt++) {
    const pattern = weightedPick(enabled, o.weight ?? (() => 1), o.rng);
    const verb = pick(pool.data.verbs, o.rng);
    const subject = pick(subjects.filter(s => pool.form(verb.id, pattern.id, s)), o.rng);
    if (!subject) continue;
    const right = pool.form(verb.id, pattern.id, subject)!;
    const rightText = textOf(right.tokens);

    // Candidate wrong sentences: same verb, other patterns (and, for mode C, other subjects).
    const seen = new Set([rightText.ur]);
    const take = (f: Form | undefined): Form | null => {
      if (!f || seen.has(textOf(f.tokens).ur)) return null;
      seen.add(textOf(f.tokens).ur);
      return f;
    };
    const otherPatterns = enabled.filter(p => p.id !== pattern.id);
    // Tempting ones (the pattern's "near" list) come first, then the rest in random order.
    const ordered = [...otherPatterns.filter(p => pattern.near.includes(p.id)), ...shuffle(otherPatterns.filter(p => !pattern.near.includes(p.id)), o.rng)];
    let wrong = ordered.map(p => take(pool.form(verb.id, p.id, subject))).filter((f): f is Form => !!f);
    if (o.mode === 'target') {
      // Mode C: one sentence has the right pattern but the wrong subject; the rest have the right subject but another pattern.
      const sameSubjectOthers = wrong.slice(0, 2);
      const otherSubject = shuffle(subjects.filter(s => s !== subject), o.rng)
        .map(s => take(pool.form(verb.id, pattern.id, s))).find(f => f) ?? null;
      wrong = otherSubject ? [otherSubject, ...sameSubjectOthers] : wrong;
    }
    wrong = wrong.slice(0, 3);
    if (wrong.length < 2) continue;

    const subjectLabel = (id: string) => pool.data.scenarios.subjects[id].lower;
    const describe = (f: Form): Pick<Option, 'pattern' | 'subject' | 'why'> => {
      const p = pool.patterns.get(f.pattern)!;
      const who = f.subject === subject ? '' : `Subject here is "${subjectLabel(f.subject)}". `;
      return { pattern: f.pattern, subject: f.subject, why: `${who}${p.name}: ${p.short}` };
    };
    const meaning = (f: Form) => english(pool, verb.id, f.subject, f.pattern, o.rng);
    const urduOption = (f: Form): Option => ({ label: textOf(f.tokens).ur, sub: textOf(f.tokens).tr, meaning: meaning(f), ...describe(f) });

    let options: Option[];
    let prompt: string;
    let shown: Token[] | null = null;
    const englishRight = english(pool, verb.id, subject, pattern.id, o.rng);

    if (o.mode === 'scenario') {
      options = [urduOption(right), ...wrong.map(urduOption)];
      prompt = englishRight;
    } else if (o.mode === 'target') {
      options = [urduOption(right), ...wrong.map(urduOption)];
      prompt = `Pattern: ${pattern.name} · Verb: ${verb.tr} (${verb.en}) · Subject: ${subjectLabel(subject)}`;
    } else {
      shown = right.tokens;
      if (o.sub === 'meaning') {
        options = [{ label: englishRight, meaning: englishRight, ...describe(right) },
          ...wrong.map(f => ({ label: meaning(f), meaning: meaning(f), ...describe(f) }))];
        prompt = 'What does this sentence mean?';
      } else {
        options = [right, ...wrong].map(f => ({ label: pool.patterns.get(f.pattern)!.name, meaning: meaning(f), ...describe(f) }));
        prompt = 'Which form is this?';
      }
    }
    // Shuffle so the right answer is not always first.
    const order = shuffle(options.map((_, i) => i), o.rng);
    const shuffled = order.map(i => options[i]);
    return {
      mode: o.mode, sub: o.sub, verb: verb.id, subject, pattern: pattern.id, prompt, shown,
      options: shuffled, correct: order.indexOf(0), answer: null,
      english: englishRight, tokens: right.tokens,
    };
  }
  return null;
}
