// Shapes of the data files in data/verbs/ and of the questions built from them.

/** [Urdu script, roman, part of speech, English gloss]: the same shape the Grammar tab already uses. */
export type Token = [script: string, roman: string, pos: string, gloss: string];

export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Mode = 'scenario' | 'identify' | 'target'; // A, B, C
export type IdentifySub = 'meaning' | 'grammar';          // the two ways to answer mode B

export interface Verb {
  id: string; ur: string; tr: string; en: string;
  eng: { base: string; third: string; ing: string; past: string; pp: string };
  /** The object used in sentences; verbs that take "ne" in the past agree with it. */
  object: { ur: string; tr: string; en: string; gender: 'm' | 'f'; number: 'sg' | 'pl' } | null;
}

/** Tense, aspect and mood are separate on purpose: a command is a mood, not a tense. */
export interface Pattern {
  id: string; name: string; level: Level;
  tense: string | null; aspect: string | null; mood: string;
  short: string;   // one-line rule shown in feedback
  near: string[];  // patterns most easily confused with this one (tempting distractors)
}

export interface Form { verb: string; pattern: string; subject: string; tokens: Token[] }

export interface SubjectEn {
  en: string; lower: string; be: string; was: string; have: string; third: boolean; addr?: string;
}
export interface Scenarios {
  subjects: Record<string, SubjectEn>;
  templates: Record<string, string[]>;
}

export interface VerbData { verbs: Verb[]; patterns: Pattern[]; forms: Form[]; scenarios: Scenarios }

export interface Option {
  label: string;      // what the button shows
  sub?: string;       // roman line under an Urdu label
  pattern: string;    // pattern this option represents
  subject: string;
  meaning: string;    // English meaning, shown in feedback
  why: string;        // why it is that pattern, shown in feedback
}

export interface Question {
  mode: Mode; sub: IdentifySub;
  verb: string; subject: string; pattern: string; // the correct answer
  prompt: string;
  shown: Token[] | null;  // the Urdu sentence being asked about (modes B), else null
  options: Option[];
  correct: number;        // index into options
  answer: number | null;  // index the learner picked
  english: string;        // meaning of the correct sentence
  tokens: Token[];        // breakdown of the correct sentence
}

export interface Stat { right: number; wrong: number; recent: string } // recent: last 10 results, "1" = right
export interface Progress {
  level: Level;
  patterns: Record<string, Stat>;
  verbs: Record<string, Stat>;
  modes: Record<string, Stat>;
  confusions: Record<string, number>; // "correctPattern>pickedPattern" -> times
}
