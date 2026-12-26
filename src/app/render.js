// The app shell: draws the current tab and keeps the header and nav in sync.

import { applyProfile } from './profile.js';
import { grammar, session, state } from './store.js';
import { icon } from './util.js';

export const view = document.querySelector('#view');

// tabs.js hands its screens in at startup (main.js); render.js never imports them.
let tabs = {};
export const registerTabs = t => { tabs = t; };

let lastScreen = '';
let lastStats = '';

export function showTab(name) {
  applyProfile();
  document.querySelectorAll('nav button').forEach(b =>
    b.classList.toggle('on', b.dataset.t === name));

  // Header chips pop when their value changes.
  const stats = document.querySelector('#stats');
  const chip = text => `<span class="stat ${lastStats && lastStats !== `${state.streak}|${state.xp}` ? 'pop' : ''}">${text}</span>`;
  stats.innerHTML = chip(icon('flame') + state.streak) + chip(icon('star') + state.xp);
  lastStats = `${state.streak}|${state.xp}`;

  // Slide content in only when the screen changes, not on every tap within it.
  const screen = name + (name === 'practice' ? session?.queue[0]?.id : '') + grammar.mode;
  view.classList.toggle('enter', screen !== lastScreen);
  lastScreen = screen;
  tabs[name]();
}
