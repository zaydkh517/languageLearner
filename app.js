// LearnUrdu: flashcards, word bank, grammar breakdowns and a grammar quiz.
// All progress lives in localStorage on this device.

const STORAGE_KEY = 'learnurdu1';
const MIN = 60e3;
const DAY = 864e5;

// Spaced repetition. A card's "box" (0-5) sets how long until it is due again,
// and the box also decides the mastery level shown to the learner.
const GAPS = [0, 10 * MIN, DAY, 3 * DAY, 5 * DAY, 14 * DAY];
const LEVELS = ['needs work', 'basic', 'basic', 'proficient', 'proficient', 'mastered'];
const LEVEL_ORDER = ['new', 'needs work', 'basic', 'proficient', 'mastered'];
const MAX_BOX = GAPS.length - 1;
const EXAMPLE_LEVELS = ['proficient', 'mastered']; // example sentences unlock here

const RETRY_AFTER = 3;  // a missed card comes back after this many other cards
const MAX_REVIEWS = 20; // due reviews per session
const AHEAD_SIZE = 10;  // cards per "review ahead" session
const PAGE_SIZE = 50;   // word bank rows shown at a time
const MAX_EXAMPLES = 3; // example sentences shown per word

const view = document.querySelector('#view');
const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;

let words = [];     // data/words.json (bank order = frequency order)
let sentences = []; // data/sentences.json
let examples = {};  // data/examples.json: word id -> list of example sentences
let verified = new Set(); // data/verified.json: items the family approved
let posList = [];   // every part of speech in use (for quiz answer choices)

let session = null; // { queue, total, right, wrong } for the current practice run
let revealed = false;
let wordLimit = PAGE_SIZE;
let grammar = { mode: 'learn', lang: 'ur', token: null, q: null, m: null };
let guideData = { topics: [], places: [] }; // data/guide.json: rule topics + phrases by place
let guideUi = { part: 'rules', topic: null, place: 'all', q: '' };

// ---------- Saved progress ----------

// Card shape: { box, due (ms timestamp), right, wrong, miss (last answer was wrong) }.
let state = loadState();
function save() {
  state.updated = Date.now(); // lets sync.js tell which device's copy is newer
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  window.scheduleSync?.();
}

function loadState() {
  try {
    return migrate(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return migrate({ cards: {}, xp: 0, streak: 0, last: 0 });
  }
}

// Fill in fields added in later versions and convert the old "due in whole days" format.
function migrate(s) {
  for (const c of Object.values(s.cards)) {
    if (c.due < 1e11) c.due *= DAY;
    c.right ??= 0;
    c.wrong ??= 0;
    c.miss ??= false;
  }
  s.quiz ??= { right: 0, wrong: 0 };
  s.verifiedOnly ??= false;
  s.best = Math.max(+s.best || 0, s.streak || 0); // best streak ever
  s.profile = cleanProfile(s.profile);
  s.goalDay ??= 0;   // which day goalCount belongs to
  s.goalCount ??= 0; // cards answered today
  s.verbs = Verbs.sanitize(s.verbs); // Verb challenge progress (verbs.js, built from src/verbs)
  return s;
}

// Whole days since 1970 in the user's LOCAL time, so a streak day starts at
// local midnight (plain Date.now()/864e5 would roll over at midnight UTC).
function today() {
  const now = new Date();
  return Math.floor((now.getTime() - now.getTimezoneOffset() * MIN) / DAY);
}

// ---------- Verification ----------

// Items are keyed w:<word id>, e:<word id>:<n> (n-th example) and s:<sentence id>.
// The "Verified only" setting hides everything the family has not approved yet.
const isVerified = key => verified.has(key);
const visible = key => !state.verifiedOnly || isVerified(key);
const pool = () => words.filter(w => visible('w:' + w.id));
const sentencePool = () => sentences.filter(s => visible('s:' + s.id));
const verifyPill = key => isVerified(key)
  ? '<span class="pill ok">✓ verified</span>'
  : '<span class="pill unverified">unverified</span>';

// ---------- Mastery ----------

function levelOf(id) {
  const card = state.cards[id];
  if (!card) return 'new';
  return card.miss ? 'needs work' : LEVELS[card.box];
}

const exampleUnlocked = id => EXAMPLE_LEVELS.includes(levelOf(id));

function levelCounts() {
  const counts = Object.fromEntries(LEVEL_ORDER.map(l => [l, 0]));
  pool().forEach(w => counts[levelOf(w.id)]++);
  return counts;
}

// ---------- Practice sessions ----------

// Build the list of cards for one practice run.
function buildSession(kind, n = 0) {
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

function startSession(kind, n) {
  session = buildSession(kind, n);
  revealed = false;
  showTab('practice');
}

// Record an answer for the card on top of the queue.
function grade(correct) {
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
  revealed = false;
  showTab('practice');
  if (correct) floatText(`+${gained} XP`); else buzz(40);
  if (state.goalCount === state.profile.goal) confetti(); // goal just reached
}

// ---------- Feedback effects ----------

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = ms => navigator.vibrate?.(ms); // haptics where supported (not iOS Safari)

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

function floatText(text) { spawn('float-xp', text); buzz(15); }

function confetti() {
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
function formatWait(ms) {
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} min`;
  if (ms < 2 * DAY) return `${Math.round(ms / (60 * MIN))} hours`;
  return `${Math.round(ms / DAY)} days`;
}

// ---------- Small HTML helpers ----------

const slug = s => s.replace(' ', '-');
const posPill = pos => `<span class="pill pos-${pos}">${pos}</span>`;
const levelPill = level => `<span class="pill lvl-${slug(level)}">${level}</span>`;
const typePill = type => `<span class="pill type-${type}">${type}</span>`;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => arr.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(p => p[1]);

// ---------- Pronunciation (files made by tools/make_audio.py) ----------

let audioFiles = new Set(); // names listed in audio/index.json
let currentAudio = null;

// Fetched as a blob first: Safari can't seek into audio served from the offline cache.
async function playAudio(name) {
  try {
    const blob = await (await fetch(`audio/ur/${name}.mp3`)).blob();
    currentAudio?.pause();
    currentAudio = new Audio(URL.createObjectURL(blob));
    currentAudio.onended = () => URL.revokeObjectURL(currentAudio.src);
    await currentAudio.play();
  } catch { /* no file or playback blocked: stay silent */ }
}
const speakBtn = name => audioFiles.has(name)
  ? `<button class="speak" aria-label="Play pronunciation" onclick="event.stopPropagation(); playAudio('${name}')">${icon('speaker')}</button>` : '';

// Up to MAX_EXAMPLES example sentences for a word (only verified ones in verified-only mode).
function exampleBlock(id) {
  const shown = (examples[id] || [])
    .map((e, n) => ({ e, n, key: `e:${id}:${n}` }))
    .filter(x => visible(x.key))
    .slice(0, MAX_EXAMPLES);
  if (!shown.length) return '<p class="note">No verified example yet.</p>';

  return shown.map(({ e, key, n }) => `
    <div class="example">
      <div class="ur small" dir="rtl">${e.ur}</div>
      <div class="tr">${e.urTr} ${speakBtn(`e-${id}-${n}`)}</div>
      <div class="pa"><span dir="rtl">${e.pa}</span> · ${e.paTr}</div>
      <div>${e.en}</div>
      ${verifyPill(key)}
    </div>`).join('');
}

const lockedHint = '<p class="note">Example sentences unlock at Proficient.</p>';
const exampleFor = id => exampleUnlocked(id) ? exampleBlock(id) : lockedHint;

// ---------- Tabs ----------

const tabs = {
  learn() {
    const counts = levelCounts();
    const dueNow = pool().filter(w => state.cards[w.id]?.due <= Date.now()).length;
    const goalDone = state.goalDay === today() ? state.goalCount : 0;
    // Word of the day: same word all day, changes at local midnight.
    const wp = pool();
    const wod = wp[Math.floor(new Date().setHours(0, 0, 0, 0) / 864e5) % wp.length];
    view.innerHTML = `
      ${wod ? `<div class="card wod">
        <small>WORD OF THE DAY</small>
        <div class="wod-pair">
          <div><div class="ur">${wod.ur}</div><div class="tr">${wod.urTr} · Urdu</div></div>
          <div><div class="ur">${wod.pa}</div><div class="tr">${wod.paTr} · Punjabi</div></div>
        </div>
        <h2>${wod.en}</h2>
      </div>` : ''}
      <div class="card hero">
        <div class="ring ${goalDone >= state.profile.goal ? 'done' : ''}" style="--p:${Math.min(100, goalDone / state.profile.goal * 100)}">
          <b>${Math.min(goalDone, state.profile.goal)}/${state.profile.goal}</b>
        </div>
        <div>
          <h2>${goalDone >= state.profile.goal ? 'Goal complete' : 'Daily goal'}</h2>
          <div class="tr">${state.streak ? `${icon('flame', 'flame')} ${state.streak}-day streak` : 'Answer a card to start a streak'}</div>
          <div class="tr">${dueNow} due now</div>
        </div>
      </div>
      <div class="card">
        <h2>Your words</h2>
        <div class="stack">${LEVEL_ORDER.map(l =>
          `<i class="lvl-${slug(l)}" style="flex-grow:${counts[l]}"></i>`).join('')}</div>
        <div class="levels">
          ${LEVEL_ORDER.map(l => `<div><b>${counts[l]}</b>${levelPill(l)}</div>`).join('')}
        </div>
        <p class="tr">${pool().length} words · ${dueNow} due for review now</p>
        ${state.verifiedOnly ? '<p class="note">Showing verified content only.</p>' : ''}
      </div>
      <button class="btn" onclick="session = null; showTab('practice')">${dueNow ? `Practice · ${dueNow} due` : 'Practice'}</button>
      <button class="btn alt" onclick="showTab('grammar')">Grammar</button>`;
  },

  practice() {
    if (!session) session = buildSession('due');
    if (!session.queue.length) return sessionEnd();

    const word = session.queue[0];
    const answer = revealed
      ? `<hr>
         <h3 class="answer">${word.en}</h3>
         ${posPill(word.pos)} ${levelPill(levelOf(word.id))} ${verifyPill('w:' + word.id)}
         ${word.note ? `<p class="note">${word.note}</p>` : ''}
         <div class="pa">Punjabi: <span dir="rtl">${word.pa}</span> (${word.paTr})</div>
         ${exampleFor(word.id)}`
      : '';
    const buttons = revealed
      ? `<div class="row">
           <button class="btn red" onclick="grade(false)">Again</button>
           <button class="btn" onclick="grade(true)">Got it</button>
         </div>`
      : `<button class="btn grey" onclick="revealed = true; showTab('practice')">Show answer</button>`;

    view.innerHTML = `
      <div class="bar"><i style="width:${session.right / session.total * 100}%"></i></div>
      <div class="card flash" ${revealed ? '' : `onclick="revealed = true; showTab('practice')"`}>
        <div class="ur">${word.ur}</div>
        <div class="tr">${word.urTr} ${speakBtn('w-' + word.id)}</div>
        ${revealed ? '' : '<div class="tap-hint">tap to reveal</div>'}
        <div class="answer-slot">${answer}</div>
      </div>
      ${buttons}`;
  },

  words() {
    const options = list => list.map(x => `<option value="${x}">${x}</option>`).join('');
    const filter = 'wordLimit = PAGE_SIZE; renderWordList()';
    view.innerHTML = `
      <input id="search" type="search" placeholder="Search..." oninput="${filter}">
      <div class="row">
        <select id="posFilter" onchange="${filter}">
          <option value="all">All types</option>${options(posList)}
        </select>
        <select id="levelFilter" onchange="${filter}">
          <option value="all">All levels</option>${options(LEVEL_ORDER)}
        </select>
      </div>
      <div id="wordList"></div>`;
    renderWordList();
  },

  grammar() {
    let body;
    if (grammar.mode === 'verbs') body = Verbs.render();
    else if (grammar.mode === 'quiz') body = quizView();
    else body = meaningView();

    view.innerHTML = `
      <div class="row">
        <button class="btn ${grammar.mode === 'learn' ? '' : 'grey'}" onclick="setMode('learn')">Meaning</button>
        <button class="btn ${grammar.mode === 'quiz' ? '' : 'grey'}" onclick="setMode('quiz')">Quiz</button>
        <button class="btn ${grammar.mode === 'verbs' ? '' : 'grey'}" onclick="setMode('verbs')">Verbs</button>
      </div>
      <div class="row" ${grammar.mode === 'verbs' ? 'hidden' : ''}>
        <button class="btn small ${grammar.lang === 'ur' ? '' : 'grey'}" onclick="setLang('ur')">Urdu</button>
        <button class="btn small ${grammar.lang === 'pa' ? '' : 'grey'}" onclick="setLang('pa')">Punjabi</button>
      </div>
      ${body}`;
  },

  guide() {
    const pick = (on, click, label) => `<button class="btn small ${on ? '' : 'grey'}" onclick="${click}">${label}</button>`;
    view.innerHTML = `
      <div class="row">
        ${pick(guideUi.part === 'rules', "setGuidePart('rules')", 'Rules')}
        ${pick(guideUi.part === 'phrases', "setGuidePart('phrases')", 'Phrases')}
      </div>
      <p class="note">Read-only reference. Punjabi here is my draft until family in Lahore checks it.</p>
      ${guideUi.part === 'rules' ? guideRulesView() : guidePhrasesView()}`;
  },

  profile() {
    const counts = levelCounts();
    const quizTotal = state.quiz.right + state.quiz.wrong;
    const total = pool().length;
    view.innerHTML = `
      ${syncCardHtml()}
      ${profileCardHtml()}
      <div class="card">
        <h2>${state.xp} XP · ${state.streak}-day streak</h2>
        <div class="levels">
          ${LEVEL_ORDER.map(l => `<div><b>${counts[l]}</b>${levelPill(l)}</div>`).join('')}
        </div>
        <p class="tr">Grammar quiz: ${state.quiz.right} of ${quizTotal} right</p>
      </div>
      <div class="card">
        <b>Words learned</b>
        <p class="note">${total - counts.new} of ${total} words started · ${counts.proficient + counts.mastered} proficient or mastered</p>
        <div class="bar"><i style="width:${total ? (total - counts.new) / total * 100 : 0}%"></i></div>
      </div>
      ${statsCardHtml()}
      ${badgesCardHtml()}
      <div class="card">
        <b>Verified only</b>
        <p class="note">Hide everything your family hasn't approved yet.
          ${verified.size} of ${words.length + sentences.length + Object.values(examples).flat().length} items are approved.</p>
        <button class="btn ${state.verifiedOnly ? '' : 'grey'}" onclick="toggleVerifiedOnly()">
          ${state.verifiedOnly ? 'On: showing verified only' : 'Off: showing everything'}</button>
      </div>
      <div class="card">
        <b>Family review</b>
        <p class="note">Send this link to family so they can check the Punjabi and Urdu.</p>
        <a href="review.html">${location.origin}/review.html</a>
      </div>
      <p class="note">Progress is saved on this device. Back it up now and then.</p>
      <button class="btn" onclick="exportBackup()">Export backup</button>
      <label class="btn grey" style="text-align:center">
        Import backup
        <input type="file" hidden accept=".json" onchange="importBackup(this.files[0])">
      </label>`;
  },
};

function toggleVerifiedOnly() {
  state.verifiedOnly = !state.verifiedOnly;
  session = null;
  grammar.q = null; grammar.m = null;
  save();
  showTab('profile');
}

// Shown when the practice queue is empty: a summary, plus choices to keep going.
function sessionEnd() {
  const unseen = pool().filter(w => !state.cards[w.id]).length;
  const upcoming = pool().filter(w => state.cards[w.id]?.due > Date.now());
  const nextDue = upcoming.length ? Math.min(...upcoming.map(w => state.cards[w.id].due)) - Date.now() : null;

  const summary = session.total
    ? `${icon('trophy', 'big')}<h2>Session complete</h2><p>${session.right} right · ${session.wrong} missed</p>`
    : `<h2>Nothing due right now</h2>`;
  const wait = nextDue !== null ? `<p class="tr">Next review is due in ${formatWait(nextDue)}.</p>` : '';

  // Offer 5 and up to 10 new words; the learner decides whether to continue.
  const sizes = unseen > 5 ? [5, Math.min(10, unseen)] : unseen ? [unseen] : [];
  const newButtons = sizes.map(n =>
    `<button class="btn" onclick="startSession('new', ${n})">Learn ${n} new words</button>`).join('');
  const ahead = upcoming.length
    ? `<button class="btn grey" onclick="startSession('ahead')">Review ahead (weakest first)</button>` : '';

  if (session.total && !session.celebrated) { session.celebrated = true; confetti(); }
  view.innerHTML = `
    <div class="card ${session.total ? 'celebrate' : ''}">${summary}${wait}<p>${unseen} new words left to learn.</p></div>
    ${newButtons}${ahead}
    <button class="btn grey" onclick="showTab('grammar'); setMode('quiz')">Take the grammar quiz</button>`;
}

// Word bank list, filtered by search box, part of speech and mastery level.
// Only the first wordLimit matches are drawn, so a 10,000-word bank stays fast.
function renderWordList() {
  const query = document.querySelector('#search').value.toLowerCase();
  const pos = document.querySelector('#posFilter').value;
  const level = document.querySelector('#levelFilter').value;
  const matches = pool().filter(w =>
    (pos === 'all' || w.pos === pos) &&
    (level === 'all' || levelOf(w.id) === level) &&
    `${w.en} ${w.urTr} ${w.paTr}`.toLowerCase().includes(query));

  const more = matches.length > wordLimit
    ? `<button class="btn grey" onclick="wordLimit += PAGE_SIZE; renderWordList()">
         Show more (${matches.length - wordLimit} left)</button>` : '';

  document.querySelector('#wordList').innerHTML =
    `<p class="tr">${matches.length} words</p>` +
    matches.slice(0, wordLimit).map(w => `
      <div class="card word">
        <div class="w">
          <div>
            <b>${w.en}</b>
            <div class="pills">${posPill(w.pos)} ${levelPill(levelOf(w.id))} ${verifyPill('w:' + w.id)}</div>
            <div class="tr">${w.urTr} ${speakBtn('w-' + w.id)}</div>
            <div class="tr pa">${w.paTr}</div>
            ${w.note ? `<div class="note">${w.note}</div>` : ''}
          </div>
          <div class="scripts">
            <div class="ur" dir="rtl">${w.ur}</div>
            <div class="ur pa" dir="rtl">${w.pa}</div>
          </div>
        </div>
        ${exampleFor(w.id)}
      </div>`).join('') + more;
}

// ---------- Grammar: sentence breakdowns ----------

// A sentence as word chips. Urdu flows right to left, so the container is rtl.
// With onPick the chips are tappable; with showPos each shows its part of speech.
function chipsHtml(tokens, { showPos = true, selected = -1, onPick = false } = {}) {
  return `<div class="chips" dir="rtl">` + tokens.map(([text, tr, pos], i) => {
    const tag = onPick ? 'button' : 'div';
    return `<${tag} class="chip pos-${pos} ${i === selected ? 'sel' : ''}"
                ${onPick ? `onclick="pickToken(${i})"` : ''}>
      <span class="ur">${text}</span><small>${tr}</small>
      ${showPos ? `<small class="posname">${pos}</small>` : ''}
    </${tag}>`;
  }).join('') + `</div>`;
}

// Multiple choice on meaning. Random direction: read Urdu/Punjabi and pick the English,
// or read the English and pick the Urdu/Punjabi. After answering, every word's job is shown.
function nextMeaning() {
  const pool = sentencePool();
  const s = pick(pool);
  // Hard mode: decoys share words with the answer (most overlap first; same type/tense break ties),
  // so the learner has to read the whole sentence. Shuffle first so equal scores vary.
  const wordSet = x => new Set(x[grammar.lang].tokens.map(t => t[0]));
  const mine = wordSet(s);
  const score = x => [...wordSet(x)].filter(w => mine.has(w)).length * 2
    + (x.type === s.type) + (x.tense === s.tense);
  const decoys = shuffle(pool.filter(x => x.id !== s.id && x.en !== s.en))
    .sort((a, b) => score(b) - score(a)).slice(0, 3);
  const toEnglish = Math.random() < 0.5;
  const options = shuffle([s, ...decoys]);
  grammar.m = { s, toEnglish, options, correct: options.indexOf(s), answer: null };
  grammar.token = null;
}

// Audio exists for Urdu only (Punjabi waits for recordings).
const sentenceSpeak = s => grammar.lang === 'ur' ? speakBtn('s-' + s.id) : '';

// A sentence token has no word id, so find its word in the bank by Urdu spelling.
// Tokens that aren't a bank word (or have no audio) get no button.
const tokenSpeak = token => {
  const w = grammar.lang === 'ur' && words.find(x => x.ur === token[0]);
  return w ? speakBtn('w-' + w.id) : '';
};

function meaningView() {
  if (sentencePool().length < 2) return '<p class="note">Need at least 2 verified sentences.</p>';
  if (!grammar.m) nextMeaning();
  const m = grammar.m;
  const lang = m.s[grammar.lang];
  const done = m.answer !== null;

  const options = m.options.map((o, i) => {
    let style = 'grey';
    if (done && i === m.correct) style = '';
    else if (done && i === m.answer) style = 'red';
    const label = m.toEnglish
      ? o.en
      : `<span class="ur" dir="rtl">${o[grammar.lang].text}</span><br><small>${o[grammar.lang].tr}</small>`;
    return `<button class="btn ${style}" ${done ? 'disabled' : ''} onclick="answerMeaning(${i})">${label}</button>`;
  }).join('');

  const prompt = m.toEnglish
    ? `<div class="ur" dir="rtl">${lang.text}</div><div class="tr">${lang.tr} ${sentenceSpeak(m.s)}</div>`
    : `<h3>${m.s.en}</h3>`;

  let breakdown = '';
  if (done) {
    const picked = lang.tokens[grammar.token];
    const detail = picked
      ? `<div class="card"><b>${picked[1]}</b> ${tokenSpeak(picked)} = ${picked[3]} ${posPill(picked[2])}
           ${picked[4] ? `<p class="note">${picked[4]}</p>` : ''}</div>`
      : `<p class="tr">Tap a word to see what it means.</p>`;
    const draftNote = grammar.lang === 'pa' && !isVerified('s:' + m.s.id)
      ? `<p class="note">Punjabi is a draft until family checks it.</p>` : '';
    const ok = m.answer === m.correct;
    breakdown = `
      <div class="card ${ok ? 'right' : 'wrong'}">
        <h3>${ok ? 'Correct! +5 XP' : 'Not quite'}</h3>
        ${chipsHtml(lang.tokens, { selected: grammar.token, onPick: true })}
        <div class="tr">${lang.tr} ${sentenceSpeak(m.s)}</div>
        <p>${m.s.en}</p>
        <div>${typePill(m.s.type)} <span class="pill tense">${m.s.tense}</span> ${verifyPill('s:' + m.s.id)}</div>
        <p class="note"><b>${m.s.type}:</b> ${m.s.typeWhy}</p>
        <p class="note"><b>${m.s.tense}:</b> ${m.s.tenseWhy}</p>
        ${draftNote}
      </div>
      ${detail}
      <button class="btn" onclick="nextMeaningQ()">Next</button>`;
  }

  return `
    <p class="tr">Pick the meaning · ${state.quiz.right} right · ${state.quiz.wrong} wrong</p>
    <div class="card">${prompt}</div>
    ${options}${breakdown}`;
}

function answerMeaning(i) {
  const m = grammar.m;
  if (m.answer !== null) return;
  m.answer = i;
  const ok = i === m.correct;
  if (ok) { state.quiz.right++; state.xp += 5; }
  else { state.quiz.wrong++; buzz(40); }
  save();
  showTab('grammar');
  if (ok) floatText('+5 XP');
}

function nextMeaningQ()   { grammar.m = null; showTab('grammar'); }
function pickToken(i)     { grammar.token = i; showTab('grammar'); }
function setLang(lang)    { grammar.lang = lang; grammar.token = null; grammar.q = null; grammar.m = null; showTab('grammar'); }
function setMode(mode)    { grammar.mode = mode; grammar.q = null; grammar.m = null; showTab('grammar'); }

// ---------- Grammar: quiz ----------

// Question marks would give the answer away, so they are hidden until a question is answered.
const hideMarks = text => text.replace(/[?؟]/g, '');
const distinct = (list, avoid) => [...new Set(list)].filter(x => x !== avoid);
const wordOrder = tokens => tokens.map(t => t[1]).join(' ');

// Each generator makes one kind of question about sentence s (tokens = its words in the chosen
// language), or returns null when the data cannot support it. nextQuestion tries them in random order.
const questionKinds = {
  type: s => ({
    prompt: 'Is this a statement, a question or a command?',
    options: ['statement', 'question', 'command'], correct: s.type, why: s.typeWhy }),

  tense: s => {
    const options = shuffle([s.tense, ...shuffle(distinct(sentences.map(x => x.tense), s.tense)).slice(0, 3)]);
    return { prompt: 'Which tense is this?', options, correct: s.tense, why: s.tenseWhy };
  },

  pos: (s, tokens) => {
    const target = Math.floor(Math.random() * tokens.length);
    const [, tr, pos, gloss, note] = tokens[target];
    return { target, prompt: `What kind of word is "${tr}" (highlighted)?`,
      options: shuffle([pos, ...shuffle(distinct(posList, pos)).slice(0, 3)]), correct: pos,
      why: `${tr} = ${gloss}.${note ? ' ' + note : ''}` };
  },

  // What does one highlighted word mean?
  word: (s, tokens) => {
    const target = Math.floor(Math.random() * tokens.length);
    const [, tr, , gloss] = tokens[target];
    const others = distinct(sentencePool().flatMap(x => x[grammar.lang].tokens.map(t => t[3])), gloss);
    if (others.length < 3) return null;
    return { target, prompt: `What does "${tr}" (highlighted) mean?`,
      options: shuffle([gloss, ...shuffle(others).slice(0, 3)]), correct: gloss, why: `${tr} = ${gloss}.` };
  },

  // Fill the blank: the English is given, pick the missing word.
  blank: (s, tokens) => {
    const target = Math.floor(Math.random() * tokens.length);
    const [, tr, pos, gloss] = tokens[target];
    const others = distinct(sentencePool().flatMap(x => x[grammar.lang].tokens
      .filter(t => t[2] === pos).map(t => t[1])), tr);
    if (others.length < 3) return null;
    const line = tokens.map((t, i) => i === target ? '____' : t[1]).join(' ');
    return { target, hideChips: true, line, prompt: `Which word fills the blank? (${s.en})`,
      options: shuffle([tr, ...shuffle(others).slice(0, 3)]), correct: tr,
      why: `${tr} = ${gloss}, a ${pos}.` };
  },

  // Which shuffled version of the sentence has the words in the right order?
  order: (s, tokens) => {
    const correct = wordOrder(tokens);
    const wrong = new Set();
    for (let tries = 0; tries < 20 && wrong.size < 3; tries++) {
      const shuffled = wordOrder(shuffle(tokens));
      if (shuffled !== correct) wrong.add(shuffled);
    }
    if (wrong.size < 3) return null;
    return { hideChips: true, prompt: `Which is the right word order for "${s.en}"?`,
      options: shuffle([correct, ...wrong]), correct,
      why: 'Urdu and Punjabi put the verb at the end, and the helper (hoon, hai...) after it.' };
  },

  // Find the one word with a given job, e.g. "Which word is the verb?".
  job: (s, tokens) => {
    const count = pos => tokens.filter(t => t[2] === pos).length;
    const unique = tokens.filter(t => count(t[2]) === 1);
    if (!unique.length) return null;
    const [, tr, pos, gloss] = pick(unique);
    const others = distinct(tokens.filter(t => t[2] !== pos).map(t => t[1]), tr);
    if (others.length < 2) return null;
    return { prompt: `Which word is the ${pos}?`, options: shuffle([tr, ...shuffle(others).slice(0, 3)]),
      correct: tr, why: `${tr} = ${gloss}, a ${pos}.` };
  },

  // Pick, from four sentences, the one that is a statement / question / command.
  which: (s, tokens) => {
    const line = x => x[grammar.lang].tr;
    const others = distinct(sentencePool().filter(x => x.type !== s.type).map(line), line(s));
    if (others.length < 3) return null;
    return { hideChips: true, prompt: `Which of these is a ${s.type}?`,
      options: shuffle([line(s), ...shuffle(others).slice(0, 3)]), correct: line(s), why: s.typeWhy };
  },
};

function nextQuestion() {
  const s = pick(sentencePool());
  const tokens = s[grammar.lang].tokens;
  for (const kind of shuffle(Object.keys(questionKinds))) {
    const q = questionKinds[kind](s, tokens);
    if (q) { grammar.q = { s, kind, answer: null, target: -1, ...q }; return; }
  }
}

function quizView() {
  if (!sentencePool().length) return '<p class="note">No verified sentences yet.</p>';
  if (!grammar.q) nextQuestion();
  const q = grammar.q;
  const done = q.answer !== null;
  const lang = q.s[grammar.lang];
  const showSentence = done || !q.hideChips;

  const options = q.options.map((opt, i) => {
    let style = 'grey';
    if (done && opt === q.correct) style = '';
    else if (done && i === q.answer) style = 'red';
    return `<button class="btn ${style}" ${done ? 'disabled' : ''} onclick="answerQuiz(${i})">${done ? opt : hideMarks(opt)}</button>`;
  }).join('');

  const ok = done && q.options[q.answer] === q.correct;
  const feedback = done
    ? `<div class="card ${ok ? 'right' : 'wrong'}">
         <h3>${ok ? 'Correct! +5 XP' : `Not quite: ${q.correct}`}</h3>
         <p>${q.why} ${q.target >= 0 ? tokenSpeak(lang.tokens[q.target]) : ''}</p>
         <p class="tr">${q.s.en} ${sentenceSpeak(q.s)}</p>
       </div>
       <button class="btn" onclick="nextQuiz()">Next</button>`
    : '';

  // Fill-the-blank shows its own line with the gap; the other kinds show the sentence unless it gives the answer away.
  const sentence = showSentence
    ? `${chipsHtml(lang.tokens, { showPos: done, selected: q.target })}<div class="tr">${done ? lang.tr : hideMarks(lang.tr)}</div>`
    : q.line ? `<div class="tr">${q.line}</div>` : '';

  return `
    <p class="tr">Quiz score: ${state.quiz.right} right · ${state.quiz.wrong} wrong</p>
    <div class="card">
      ${sentence}
      <h3>${q.prompt}</h3>
    </div>
    ${options}${feedback}`;
}

function answerQuiz(i) {
  const q = grammar.q;
  if (q.answer !== null) return;
  q.answer = i;
  const ok = q.options[i] === q.correct;
  if (ok) { state.quiz.right++; state.xp += 5; }
  else { state.quiz.wrong++; buzz(40); }
  save();
  showTab('grammar');
  if (ok) floatText('+5 XP');
}

function nextQuiz() { grammar.q = null; showTab('grammar'); }

// ---------- Guide: rules and phrases to read and listen to (no quizzing) ----------

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const guidePick = (on, click, label) => `<button class="pick ${on ? 'on' : ''}" onclick="${click}">${label}</button>`;

// One phrase or example: English, Urdu (script + transliteration + audio), Punjabi.
const guideLine = (p, audioName) => `
  <div class="example">
    <div>${esc(p.en)}</div>
    <div class="ur small" dir="rtl">${esc(p.ur)}</div>
    <div class="tr">${esc(p.urTr)} ${speakBtn(audioName)}</div>
    <div class="pa"><span dir="rtl">${esc(p.pa)}</span> · ${esc(p.paTr)}</div>
  </div>`;

const guideTable = t => `
  <div class="tbl-wrap"><table class="tbl">
    <tr>${t.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>
    ${t.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
  </table></div>`;

// Each section folds open, so a long topic can be skimmed by its headings.
const guideSection = (s, open) => `
  <details class="card guide-sec" ${open ? 'open' : ''}>
    <summary>${esc(s.h)}</summary>
    ${s.text ? `<p class="note">${esc(s.text)}</p>` : ''}
    ${s.table ? guideTable(s.table) : ''}
    ${(s.ex || []).map(e => guideLine(e, 'g-' + e.id)).join('')}
  </details>`;

function guideRulesView() {
  const topic = guideData.topics.find(t => t.id === guideUi.topic);
  if (!topic) {
    return guideData.topics.map(t => `
      <div class="card" onclick="openGuideTopic('${t.id}')">
        <h2>${esc(t.title)}</h2>
        <p class="tr">${esc(t.blurb)}</p>
        <span class="pill">${t.sections.length} sections</span>
      </div>`).join('');
  }
  return `
    <div class="picks">
      ${guidePick(false, 'openGuideTopic(null)', '← All')}
      ${guideData.topics.map(t => guidePick(t.id === topic.id, `openGuideTopic('${t.id}')`, esc(t.title))).join('')}
    </div>
    ${topic.sections.map((s, i) => guideSection(s, i === 0)).join('')}`;
}

function guidePhrasesView() {
  return `
    <input id="guide-search" type="search" placeholder="Search phrases (English, Urdu or Punjabi)" value="${esc(guideUi.q)}" oninput="searchGuide(this.value)">
    <div class="picks">
      ${guidePick(guideUi.place === 'all', "setGuidePlace('all')", 'All')}
      ${guideData.places.map(p => guidePick(guideUi.place === p.id, `setGuidePlace('${p.id}')`, esc(p.title))).join('')}
    </div>
    <div id="guide-list">${guidePhraseList()}</div>`;
}

// Phrase cards for the chosen place (or all), filtered by the search text.
function guidePhraseList() {
  const q = guideUi.q.trim().toLowerCase();
  const match = p => !q || [p.en, p.urTr, p.paTr, p.ur, p.pa].some(t => t.toLowerCase().includes(q));
  const html = guideData.places
    .filter(pl => guideUi.place === 'all' || pl.id === guideUi.place)
    .map(pl => {
      const list = pl.phrases.filter(match);
      return list.length ? `<div class="card"><h2>${esc(pl.title)}</h2>${list.map(p => guideLine(p, 'p-' + p.id)).join('')}</div>` : '';
    }).join('');
  return html || '<p class="note">No phrases match.</p>';
}

function setGuidePart(part) { guideUi.part = part; showTab('guide'); }
function openGuideTopic(id) { guideUi.topic = id; showTab('guide'); window.scrollTo(0, 0); }
function setGuidePlace(id)  { guideUi.place = id; showTab('guide'); }
function searchGuide(text)  { guideUi.q = text; document.querySelector('#guide-list').innerHTML = guidePhraseList(); }

// ---------- App shell ----------

let lastScreen = '';
let lastStats = '';

function showTab(name) {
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

// Download progress as a JSON file.
function exportBackup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)]));
  link.download = 'learnurdu-backup.json';
  link.click();
}

// Rebuild a state object from untrusted data (backup file or cloud copy). Only known
// words and fields are kept, and every value is coerced to a number or boolean, so
// bad data can't inject HTML or break the page.
function sanitizeState(data) {
  if (!data?.cards) throw new Error('missing cards');
  const cards = {};
  for (const w of words) {
    const c = data.cards[w.id];
    if (!c) continue;
    cards[w.id] = {
      box: Math.min(MAX_BOX, Math.max(0, Math.trunc(+c.box) || 0)),
      due: +c.due || 0,
      right: +c.right || 0,
      wrong: +c.wrong || 0,
      miss: !!c.miss,
    };
  }
  return migrate({
    cards,
    xp: +data.xp || 0,
    streak: +data.streak || 0,
    last: +data.last || 0,
    quiz: { right: +data.quiz?.right || 0, wrong: +data.quiz?.wrong || 0 },
    verifiedOnly: !!data.verifiedOnly,
    best: +data.best || 0,
    profile: cleanProfile(data.profile),
    verbs: Verbs.sanitize(data.verbs),
    updated: +data.updated || 0,
  });
}

// Restore progress from a backup file.
async function importBackup(file) {
  try {
    state = sanitizeState(JSON.parse(await file.text()));
    save();
    showTab('profile');
  } catch {
    alert('Not a valid backup file');
  }
}

// Startup
Verbs.init({
  progress: () => state.verbs,
  save,
  addXp: n => { state.xp += n; },
  chipsHtml,
  rerender: () => showTab('grammar'),
  cheer: floatText,
  buzz,
  speakBtn,
});
document.querySelectorAll('nav button').forEach(b =>
  b.onclick = () => { if (b.dataset.t === 'practice') session = null; showTab(b.dataset.t); });

fetch('audio/index.json').then(r => r.json()).then(list => { audioFiles = new Set(list); }).catch(() => {});

Promise.all(['words', 'sentences', 'examples', 'verified', 'guide'].map(name =>
  fetch(`data/${name}.json`).then(r => r.json())
)).then(([w, s, e, v, g]) => {
  words = w; sentences = s; examples = e; verified = new Set(v.approved); guideData = g;
  posList = [...new Set(words.map(x => x.pos))];
  showTab('learn');
  window.syncNow?.().then(() => showTab(document.querySelector('nav .on').dataset.t));
});

navigator.storage?.persist?.(); // ask the browser not to evict saved progress
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
