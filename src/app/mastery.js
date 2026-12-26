// Which items are visible (verified-only mode) and how well each word is known.

import { EXAMPLE_LEVELS, LEVELS, LEVEL_ORDER } from './config.js';
import { sentences, state, verified, words } from './store.js';

// ---------- Verification ----------

// Items are keyed w:<word id>, e:<word id>:<n> (n-th example) and s:<sentence id>.
// The "Verified only" setting hides everything the family has not approved yet.
export const isVerified = key => verified.has(key);
export const visible = key => !state.verifiedOnly || isVerified(key);
export const pool = () => words.filter(w => visible('w:' + w.id));
export const sentencePool = () => sentences.filter(s => visible('s:' + s.id));
export const verifyPill = key => isVerified(key)
  ? '<span class="pill ok">✓ verified</span>'
  : '<span class="pill unverified">unverified</span>';

// ---------- Mastery ----------

export function levelOf(id) {
  const card = state.cards[id];
  if (!card) return 'new';
  return card.miss ? 'needs work' : LEVELS[card.box];
}

export const exampleUnlocked = id => EXAMPLE_LEVELS.includes(levelOf(id));

export function levelCounts() {
  const counts = Object.fromEntries(LEVEL_ORDER.map(l => [l, 0]));
  pool().forEach(w => counts[levelOf(w.id)]++);
  return counts;
}
