// App data (loaded from public/data) and the saved progress object. Other modules import
// these as live bindings, so they always see the current value; change them with the setters.

import * as Verbs from '../verbs/index.ts';
import { cleanProfile } from './avatar.js';
import { DAY, MIN, PAGE_SIZE, STORAGE_KEY } from './config.js';
import { count } from './util.js';

export let words = [];     // data/words.json (bank order = frequency order)
export let sentences = []; // data/sentences.json
export let examples = {};  // data/examples.json: word id -> list of example sentences
export let verified = new Set(); // data/verified.json: items the family approved
export let posList = [];   // every part of speech in use (for quiz answer choices)

export let session = null; // { queue, total, right, wrong } for the current practice run
export let revealed = false;
export let wordLimit = PAGE_SIZE;
export const grammar = { mode: 'learn', lang: 'ur', token: null, q: null, m: null };
export let guideData = { topics: [], places: [] }; // data/guide.json: rule topics + phrases by place
export const guideUi = { part: 'rules', topic: null, place: 'all', q: '' };

// Imported bindings are read-only, so other modules change these through setters.
export const setSession = s => { session = s; };
export const setRevealed = v => { revealed = v; };
export const setWordLimit = n => { wordLimit = n; };

export function setData(data) {
  ({ words, sentences, examples, guideData } = data);
  verified = new Set(data.approved);
  posList = [...new Set(words.map(w => w.pos))];
}

// ---------- Saved progress ----------

// sync.js registers itself here, so this file never has to import it.
let afterSave = () => {};
export const onSave = fn => { afterSave = fn; };

// Card shape: { box, due (ms timestamp), right, wrong, miss (last answer was wrong) }.
export let state = loadState();
export const setState = s => { state = s; };
export function save() {
  state.updated = Date.now(); // lets sync.js tell which device's copy is newer
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  afterSave();
}

function loadState() {
  try {
    return migrate(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    // Unreadable save: keep the original aside, because the next save() would overwrite it.
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) localStorage.setItem(STORAGE_KEY + '-corrupt', raw);
    return migrate({ cards: {}, xp: 0, streak: 0, last: 0 });
  }
}

// Fill in fields added in later versions and convert the old "due in whole days" format.
export function migrate(s) {
  for (const c of Object.values(s.cards)) {
    if (c.due < 1e11) c.due *= DAY;
    c.right ??= 0;
    c.wrong ??= 0;
    c.miss ??= false;
  }
  s.quiz ??= { right: 0, wrong: 0 };
  s.verifiedOnly ??= false;
  s.best = Math.max(count(s.best), count(s.streak)); // best streak ever
  s.profile = cleanProfile(s.profile);
  s.goalDay ??= 0;   // which day goalCount belongs to
  s.goalCount ??= 0; // cards answered today
  s.verbs = Verbs.sanitize(s.verbs); // Verb challenge progress (verbs.js, built from src/verbs)
  return s;
}

// Whole days since 1970 in the user's LOCAL time, so a streak day starts at
// local midnight (plain Date.now()/864e5 would roll over at midnight UTC).
export function today() {
  const now = new Date();
  return Math.floor((now.getTime() - now.getTimezoneOffset() * MIN) / DAY);
}
