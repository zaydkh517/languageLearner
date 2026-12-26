// Practice sessions: building the queue and grading answers.

import { AHEAD_SIZE, GAPS, MAX_BOX, MAX_REVIEWS, RETRY_AFTER } from './config.js';
import { buzz, confetti, floatText } from './effects.js';
import { pool } from './mastery.js';
import { showTab } from './render.js';
import { save, session, setRevealed, setSession, state, today } from './store.js';

// ---------- Practice sessions ----------

// Build the list of cards for one practice run.
export function buildSession(kind, n = 0) {
  const now = Date.now();
  const card = w => state.cards[w.id];
  let list = [];

  if (kind === 'due') {          // reviews whose time has come, oldest first
    list = pool().filter(w => card(w)?.due <= now)
                 .sort((a, b) => card(a).due - card(b).due)
                 .slice(0, MAX_REVIEWS);
  } else if (kind === 'new') {   // words never seen, in bank order
    list = pool().filter(w => !card(w)).slice(0, n);
  } else if (kind === 'ahead') { // not due yet: weakest first
    list = pool().filter(w => card(w)?.due > now)
                 .sort((a, b) => card(a).box - card(b).box || card(a).due - card(b).due)
                 .slice(0, AHEAD_SIZE);
  }
  return { queue: list, total: list.length, right: 0, wrong: 0 };
}

export function startSession(kind, n) {
  setSession(buildSession(kind, n));
  setRevealed(false);
  showTab('practice');
}

// Practice tab with a fresh queue of due cards.
export function openPractice() {
  setSession(null);
  showTab('practice');
}

export function reveal() {
  setRevealed(true);
  showTab('practice');
}

// Record an answer for the card on top of the queue.
export function grade(correct) {
  const word = session.queue.shift();
  const card = state.cards[word.id] || { box: 0, due: 0, right: 0, wrong: 0, miss: false };
  const wasDue = card.due <= Date.now(); // practicing early must not inflate mastery
  let gained = 0;

  if (correct) {
    card.right++;
    card.miss = false;
    session.right++;
    if (wasDue) {
      card.box = Math.min(card.box + 1, MAX_BOX);
      card.due = Date.now() + GAPS[card.box];
      gained = 10;
    } else {
      gained = 2;
    }
    state.xp += gained;
  } else {
    card.wrong++;
    card.miss = true;
    card.box = Math.max(0, card.box - 2);
    card.due = Date.now();
    session.wrong++;
    // Shuffle the missed card back in a few cards later instead of asking again right away.
    session.queue.splice(Math.min(RETRY_AFTER, session.queue.length), 0, word);
  }
  state.cards[word.id] = card;

  // Streak grows if the last activity was yesterday, otherwise restarts at 1.
  if (state.last !== today()) {
    state.streak = state.last === today() - 1 ? state.streak + 1 : 1;
    state.last = today();
    state.best = Math.max(state.best, state.streak);
  }

  // Daily goal ring: counts every answer, resets each local day.
  if (state.goalDay !== today()) { state.goalDay = today(); state.goalCount = 0; }
  state.goalCount++;

  save();
  setRevealed(false);
  showTab('practice');
  if (correct) floatText(`+${gained} XP`); else buzz(40);
  if (state.goalCount === state.profile.goal) confetti(); // goal just reached
}
