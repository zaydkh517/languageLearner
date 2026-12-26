// Small feedback effects: floating XP, confetti, vibration.

import { DAY, MIN } from './config.js';
import { pick } from './util.js';

// ---------- Feedback effects ----------

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const buzz = ms => navigator.vibrate?.(ms); // haptics where supported (not iOS Safari)

// A short-lived element appended to <body>; removed when its animation ends.
function spawn(className, text = '', style = {}) {
  if (reducedMotion) return;
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  Object.assign(el.style, style);
  el.onanimationend = () => el.remove();
  document.body.append(el);
}

export function floatText(text) { spawn('float-xp', text); buzz(15); }

export function confetti() {
  const colors = ['#2b7fff', '#5a9dff', '#ff8a00', '#ffb347', '#ffffff'];
  for (let i = 0; i < 40; i++) {
    spawn('confetti', '', {
      left: Math.random() * 100 + 'vw',
      background: pick(colors),
      '--dx': (Math.random() * 160 - 80) + 'px',
      '--t': (1.6 + Math.random() * 1.4) + 's',
    });
  }
  buzz([20, 40, 20]);
}

// "8 min", "3 hours", "2 days"
export function formatWait(ms) {
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} min`;
  if (ms < 2 * DAY) return `${Math.round(ms / (60 * MIN))} hours`;
  return `${Math.round(ms / DAY)} days`;
}
