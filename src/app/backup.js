// Export and import of progress. Imported data is untrusted, so it is rebuilt field by field.

import * as Verbs from '../verbs/index.ts';
import { cleanProfile } from './avatar.js';
import { MAX_BOX } from './config.js';
import { showTab } from './render.js';
import { count } from './util.js';
import { migrate, save, setState, state, words } from './store.js';

// Download progress as a JSON file.
export function exportBackup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)]));
  link.download = 'learnurdu-backup.json';
  link.click();
}

// Rebuild a state object from untrusted data (backup file or cloud copy). Only known
// words and fields are kept, and every value is coerced to a number or boolean, so
// bad data can't inject HTML or break the page.
export function sanitizeState(data) {
  if (!data?.cards) throw new Error('missing cards');
  const cards = {};
  for (const w of words) {
    const c = data.cards[w.id];
    if (!c) continue;
    cards[w.id] = {
      box: Math.min(MAX_BOX, Math.max(0, Math.trunc(+c.box) || 0)),
      due: count(c.due),
      right: count(c.right),
      wrong: count(c.wrong),
      miss: !!c.miss,
    };
  }
  return migrate({
    cards,
    xp: count(data.xp),
    streak: count(data.streak),
    last: count(data.last),
    quiz: { right: count(data.quiz?.right), wrong: count(data.quiz?.wrong) },
    verifiedOnly: !!data.verifiedOnly,
    best: count(data.best),
    profile: cleanProfile(data.profile),
    verbs: Verbs.sanitize(data.verbs),
    updated: count(data.updated),
  });
}

// Restore progress from a backup file.
export async function importBackup(file) {
  try {
    setState(sanitizeState(JSON.parse(await file.text())));
    save();
    showTab('profile');
  } catch {
    alert('Not a valid backup file');
  }
}
