// LearnUrdu: flashcards with spaced repetition, a word bank, and grammar breakdowns.
// All progress lives in localStorage on this device.

const STORAGE_KEY = 'learnurdu1';
const REVIEW_GAPS = [0, 1, 3, 7, 14]; // days until next review, indexed by box (0-4)
const NEW_PER_DAY = 10;               // brand-new cards introduced per day

const view = document.querySelector('#view');

// Whole days since 1970 in the user's LOCAL time, so "a new day" starts at
// local midnight (plain Date.now()/864e5 would roll over at midnight UTC).
function today() {
  const now = new Date();
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 6e4) / 864e5);
}

let words = [];      // data/words.json
let sentences = [];  // data/sentences.json
let current = null;  // card being practiced
let revealed = false;
let grammar = { id: null, lang: 'ur', token: null }; // what the Grammar tab is showing

// Progress: per-card box + due day + first-seen day, plus XP and streak.
let state = JSON.parse(
  localStorage.getItem(STORAGE_KEY) || '{"cards":{},"xp":0,"streak":0,"last":0}'
);
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

// Cards to practice now: reviews that are due, then new cards up to the daily cap.
function reviewQueue() {
  const reviews = words.filter(w => state.cards[w.id] && state.cards[w.id].due <= today());
  const introducedToday = Object.values(state.cards).filter(c => c.first === today()).length;
  const fresh = words
    .filter(w => !state.cards[w.id])
    .slice(0, Math.max(0, NEW_PER_DAY - introducedToday));
  return [...reviews, ...fresh];
}

// Record an answer: right moves the card up a box, wrong sends it back to box 0.
function grade(correct) {
  const card = state.cards[current.id] || { box: 0, first: today() };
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

// Small colored label for a part of speech (color comes from the pos-* CSS class).
const posPill = pos => `<span class="pill pos-${pos}">${pos}</span>`;

// One render function per tab.
const tabs = {
  learn() {
    const queue = reviewQueue();
    const reviews = queue.filter(w => state.cards[w.id]).length;
    view.innerHTML = `
      <div class="card">
        <h2>Welcome!</h2>
        <p>${words.length} words in the bank, ${sentences.length} sentences to dissect.</p>
        <p>Today: ${reviews} to review, ${queue.length - reviews} new.</p>
      </div>
      <button class="btn" onclick="showTab('practice')">Practice now</button>
      <button class="btn grey" onclick="showTab('grammar')">Dissect a sentence</button>`;
  },

  practice() {
    current = current || reviewQueue()[0];
    if (!current) {
      view.innerHTML = `
        <div class="card">
          <h2>All caught up 🎉</h2>
          <p>Come back later for more reviews.</p>
        </div>`;
      return;
    }

    // Front shows the Urdu script; the answer reveals meaning, part of speech and Punjabi.
    const answer = revealed
      ? `<hr>
         <h3>${current.en}</h3>
         ${posPill(current.pos)}
         ${current.note ? `<p class="note">${current.note}</p>` : ''}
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
    const posOptions = [...new Set(words.map(w => w.pos))]
      .map(p => `<option value="${p}">${p}</option>`).join('');
    view.innerHTML = `
      <div class="row">
        <input id="search" placeholder="Search..." oninput="renderWordList()">
        <select id="posFilter" onchange="renderWordList()">
          <option value="all">All types</option>${posOptions}
        </select>
      </div>
      <div id="wordList"></div>`;
    renderWordList();
  },

  grammar() {
    const sentence = sentences.find(s => s.id === grammar.id);
    view.innerHTML = sentence ? sentenceDetail(sentence) : sentenceList();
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

// Word bank list, filtered by the search box and part-of-speech dropdown.
function renderWordList() {
  const query = document.querySelector('#search').value.toLowerCase();
  const pos = document.querySelector('#posFilter').value;
  const matches = words.filter(w =>
    (pos === 'all' || w.pos === pos) &&
    `${w.en} ${w.urTr} ${w.paTr}`.toLowerCase().includes(query));

  document.querySelector('#wordList').innerHTML =
    `<p class="tr">${matches.length} words</p>` +
    matches.map(w => `
      <div class="card w">
        <div>
          <b>${w.en}</b> ${posPill(w.pos)}
          <div class="tr">${w.urTr} · <span class="pa">${w.paTr}</span></div>
          ${w.note ? `<div class="note">${w.note}</div>` : ''}
        </div>
        <div class="ur" dir="rtl">${w.ur}</div>
      </div>`).join('');
}

// Grammar tab: list of sentences to open.
function sentenceList() {
  return `<p class="tr">Tap a sentence to see every word's job and the tense.</p>` +
    sentences.map(s => `
      <div class="card w" onclick="openSentence('${s.id}')">
        <div><b>${s.en}</b><div>${typePill(s.type)} <span class="pill tense">${s.tense}</span></div></div>
      </div>`).join('');
}

const typePill = type => `<span class="pill type-${type}">${type}</span>`;

// Grammar tab: one sentence broken into colored word chips.
function sentenceDetail(s) {
  const lang = s[grammar.lang];
  const chips = lang.tokens.map(([text, tr], i) => `
    <button class="chip pos-${lang.tokens[i][2]} ${i === grammar.token ? 'sel' : ''}"
            onclick="pickToken(${i})">
      <span class="ur">${text}</span><small>${tr}</small>
      <small class="posname">${lang.tokens[i][2]}</small>
    </button>`).join('');

  const picked = lang.tokens[grammar.token];
  const detail = picked
    ? `<div class="card"><b>${picked[1]}</b> = ${picked[3]} ${posPill(picked[2])}
         ${picked[4] ? `<p class="note">${picked[4]}</p>` : ''}</div>`
    : `<p class="tr">Tap a word to see what it does.</p>`;

  const punjabiNote = grammar.lang === 'pa'
    ? `<p class="note">Punjabi is a draft until family checks it.</p>` : '';

  return `
    <button class="btn grey" onclick="closeSentence()">← All sentences</button>
    <div class="row">
      <button class="btn ${grammar.lang === 'ur' ? '' : 'grey'}" onclick="setLang('ur')">Urdu</button>
      <button class="btn ${grammar.lang === 'pa' ? '' : 'grey'}" onclick="setLang('pa')">Punjabi</button>
    </div>
    <div class="card">
      <div class="chips" dir="rtl">${chips}</div>
      <div class="tr">${lang.tr}</div>
      <h3>${s.en}</h3>
      <div>${typePill(s.type)} <span class="pill tense">${s.tense}</span></div>
      <p class="note"><b>${s.type}:</b> ${s.typeWhy}</p>
      <p class="note"><b>${s.tense}:</b> ${s.tenseWhy}</p>
      ${punjabiNote}
    </div>
    ${detail}`;
}

function openSentence(id) { grammar = { id, lang: grammar.lang, token: null }; showTab('grammar'); }
function closeSentence()  { grammar.id = null; showTab('grammar'); }
function setLang(lang)    { grammar.lang = lang; grammar.token = null; showTab('grammar'); }
function pickToken(i)     { grammar.token = i; showTab('grammar'); }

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

Promise.all([
  fetch('data/words.json').then(r => r.json()),
  fetch('data/sentences.json').then(r => r.json()),
]).then(([w, s]) => { words = w; sentences = s; showTab('learn'); });

navigator.storage?.persist?.(); // ask the browser not to evict saved progress
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
