// Grammar tab: sentence breakdowns, meaning quiz and the typed quiz.

import { speakBtn } from './audio.js';
import { buzz, floatText } from './effects.js';
import { isVerified, pool, sentencePool, verifyPill } from './mastery.js';
import { showTab } from './render.js';
import { grammar, posList, save, sentences, state, verified, words } from './store.js';
import { pick, posPill, shuffle, typePill } from './util.js';

// ---------- Grammar: sentence breakdowns ----------

// A sentence as word chips. Urdu flows right to left, so the container is rtl.
// With onPick the chips are tappable; with showPos each shows its part of speech.
export function chipsHtml(tokens, { showPos = true, selected = -1, onPick = false } = {}) {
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
  // Distinct English too: two decoys with the same English would be indistinguishable options.
  const seen = new Set([s.en]);
  const decoys = shuffle(pool.filter(x => x.id !== s.id))
    .sort((a, b) => score(b) - score(a))
    .filter(x => !seen.has(x.en) && seen.add(x.en))
    .slice(0, 3);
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

export function meaningView() {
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

export function answerMeaning(i) {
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

export function nextMeaningQ()   { grammar.m = null; showTab('grammar'); }
export function pickToken(i)     { grammar.token = i; showTab('grammar'); }
export function setLang(lang)    { grammar.lang = lang; grammar.token = null; grammar.q = null; grammar.m = null; showTab('grammar'); }
export function setMode(mode)    { grammar.mode = mode; grammar.q = null; grammar.m = null; showTab('grammar'); }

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

export function quizView() {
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

export function answerQuiz(i) {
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

export function nextQuiz() { grammar.q = null; showTab('grammar'); }
