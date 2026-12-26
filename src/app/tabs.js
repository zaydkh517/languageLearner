// The Learn, Practice, Word Bank, Grammar, Guide and Profile screens.

import * as Verbs from '../verbs/index.ts';
import { exampleFor, speakBtn } from './audio.js';
import { DAY, LEVEL_ORDER, PAGE_SIZE } from './config.js';
import { confetti, formatWait } from './effects.js';
import { meaningView, quizView } from './grammar.js';
import { guidePhrasesView, guideRulesView, setGuidePart } from './guide.js';
import { levelCounts, levelOf, pool, verifyPill } from './mastery.js';
import { badgesCardHtml, profileCardHtml, statsCardHtml } from './profile.js';
import { showTab, view } from './render.js';
import { examples, grammar, guideUi, posList, revealed, save, sentences, session, setSession, setWordLimit, state, today, verified, wordLimit, words } from './store.js';
import { buildSession } from './study.js';
import { syncCardHtml } from './sync.js';
import { icon, levelPill, pick, posPill, slug } from './util.js';

// ---------- Tabs ----------

export const tabs = {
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
      <button class="btn" onclick="openPractice()">${dueNow ? `Practice · ${dueNow} due` : 'Practice'}</button>
      <button class="btn alt" onclick="showTab('grammar')">Grammar</button>`;
  },

  practice() {
    if (!session) setSession(buildSession('due'));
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
      : `<button class="btn grey" onclick="reveal()">Show answer</button>`;

    view.innerHTML = `
      <div class="bar"><i style="width:${session.right / session.total * 100}%"></i></div>
      <div class="card flash" ${revealed ? '' : `onclick="reveal()"`}>
        <div class="ur">${word.ur}</div>
        <div class="tr">${word.urTr} ${speakBtn('w-' + word.id)}</div>
        ${revealed ? '' : '<div class="tap-hint">tap to reveal</div>'}
        <div class="answer-slot">${answer}</div>
      </div>
      ${buttons}`;
  },

  words() {
    const options = list => list.map(x => `<option value="${x}">${x}</option>`).join('');
    const filter = 'resetWordList()';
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

export function toggleVerifiedOnly() {
  state.verifiedOnly = !state.verifiedOnly;
  setSession(null);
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
// Search box or filter changed: back to the first page.
export function resetWordList() {
  setWordLimit(PAGE_SIZE);
  renderWordList();
}

export function moreWords() {
  setWordLimit(wordLimit + PAGE_SIZE);
  renderWordList();
}

// Only the first wordLimit matches are drawn, so a 10,000-word bank stays fast.
export function renderWordList() {
  const query = document.querySelector('#search').value.toLowerCase();
  const pos = document.querySelector('#posFilter').value;
  const level = document.querySelector('#levelFilter').value;
  const matches = pool().filter(w =>
    (pos === 'all' || w.pos === pos) &&
    (level === 'all' || levelOf(w.id) === level) &&
    `${w.en} ${w.urTr} ${w.paTr}`.toLowerCase().includes(query));

  const more = matches.length > wordLimit
    ? `<button class="btn grey" onclick="moreWords()">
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
