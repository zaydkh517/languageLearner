// LearnUrdu: flashcards with spaced repetition. All progress lives in localStorage.

const STORAGE_KEY = 'learnurdu1';
const REVIEW_GAPS = [0, 1, 3, 7, 14]; // days until next review, indexed by box (0-4)

const view = document.querySelector('#view');
const today = () => Math.floor(Date.now() / 864e5); // whole days since 1970

let words = [];     // loaded from data/words.json
let current = null; // card being practiced
let revealed = false;

// Progress: per-card box + due day, plus XP and streak.
let state = JSON.parse(
  localStorage.getItem(STORAGE_KEY) || '{"cards":{},"xp":0,"streak":0,"last":0}'
);
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

// Cards never seen, or whose due day has arrived.
function dueWords() {
  return words.filter(w => (state.cards[w.id]?.due ?? 0) <= today());
}

// Record an answer: right moves the card up a box, wrong sends it back to box 0.
function grade(correct) {
  const card = state.cards[current.id] || { box: 0 };
  card.box = correct ? Math.min(card.box + 1, 4) : 0;
  card.due = today() + (correct ? REVIEW_GAPS[card.box] || 1 : 0);
  state.cards[current.id] = card;

  if (correct) state.xp += 10;

  // Streak grows if the last review was yesterday, otherwise restarts at 1.
  if (state.last !== today()) {
    state.streak = state.last === today() - 1 ? state.streak + 1 : 1;
    state.last = today();
  }

  save();
  current = null;
  revealed = false;
  showTab('practice');
}

// One render function per tab.
const tabs = {
  learn() {
    view.innerHTML = `
      <div class="card">
        <h2>Welcome!</h2>
        <p>${words.length} words loaded. ${dueWords().length} due for review.</p>
        <p>Lessons and sentence breakdowns come next.</p>
      </div>
      <button class="btn" onclick="showTab('practice')">Practice now</button>`;
  },

  practice() {
    current = current || dueWords()[0];
    if (!current) {
      view.innerHTML = `
        <div class="card">
          <h2>All caught up 🎉</h2>
          <p>Come back later for more reviews.</p>
        </div>`;
      return;
    }

    // Front shows the Urdu script; the answer reveals meaning and Punjabi.
    const answer = revealed
      ? `<hr>
         <h3>${current.en}</h3>
         <div class="pa">Punjabi: <span dir="rtl">${current.pa}</span> (${current.paTr})</div>`
      : '';
    const buttons = revealed
      ? `<div class="row">
           <button class="btn red" onclick="grade(false)">Again</button>
           <button class="btn" onclick="grade(true)">Got it</button>
         </div>`
      : `<button class="btn grey" onclick="revealed = true; showTab('practice')">Show answer</button>`;

    view.innerHTML = `
      <div class="card">
        <div class="ur">${current.ur}</div>
        <div class="tr">${current.urTr}</div>
        ${answer}
      </div>
      ${buttons}`;
  },

  words() {
    view.innerHTML = words.map(w => `
      <div class="card w">
        <div>
          <b>${w.en}</b>
          <div class="tr">${w.urTr} · <span class="pa">${w.paTr}</span></div>
        </div>
        <div class="ur" dir="rtl">${w.ur}</div>
      </div>`).join('');
  },

  profile() {
    view.innerHTML = `
      <div class="card">
        <h2>${state.xp} XP · ${state.streak}-day streak</h2>
        <p>Progress is saved on this device. Back it up now and then.</p>
      </div>
      <button class="btn" onclick="exportBackup()">Export backup</button>
      <label class="btn grey" style="text-align:center">
        Import backup
        <input type="file" hidden accept=".json" onchange="importBackup(this.files[0])">
      </label>`;
  },
};

function showTab(name) {
  document.querySelectorAll('nav button').forEach(b =>
    b.classList.toggle('on', b.dataset.t === name));
  document.querySelector('#stats').textContent = `🔥${state.streak}  ⭐${state.xp}`;
  tabs[name]();
}

// Download progress as a JSON file.
function exportBackup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)]));
  link.download = 'learnurdu-backup.json';
  link.click();
}

// Restore progress from a backup file. Only known fields are kept, and the
// numbers are coerced, so a bad file can't inject HTML into the page.
async function importBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data.cards) throw new Error('missing cards');
    state = {
      cards: data.cards,
      xp: +data.xp || 0,
      streak: +data.streak || 0,
      last: +data.last || 0,
    };
    save();
    showTab('profile');
  } catch {
    alert('Not a valid backup file');
  }
}

// Startup
document.querySelectorAll('nav button').forEach(b =>
  b.onclick = () => showTab(b.dataset.t));

fetch('data/words.json')
  .then(r => r.json())
  .then(data => { words = data; showTab('learn'); });

navigator.storage?.persist?.(); // ask the browser not to evict saved progress
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
