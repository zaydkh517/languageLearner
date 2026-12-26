// Entry point. Loads the data, hands the screens to the renderer, makes the functions used by
// onclick="..." attributes reachable from the page, and starts the app.
// esbuild bundles this file into public/js/app.js (npm run build).

import * as Verbs from '../verbs/index.ts';
import { playAudio, setAudioFiles, speakBtn } from './audio.js';
import * as backup from './backup.js';
import { buzz, floatText } from './effects.js';
import * as grammar from './grammar.js';
import * as guide from './guide.js';
import * as mastery from './mastery.js';
import * as profile from './profile.js';
import { registerTabs, showTab } from './render.js';
import * as store from './store.js';
import * as study from './study.js';
import * as sync from './sync.js';
import * as tabs from './tabs.js';

// The HTML is built from template strings with onclick="name(...)", which can only call globals.
// shortcut: replace with one delegated click listener (data-action attributes) if this list keeps growing.
Object.assign(window, {
  Verbs, showTab, playAudio,
  startSession: study.startSession, openPractice: study.openPractice, reveal: study.reveal, grade: study.grade,
  setMode: grammar.setMode, setLang: grammar.setLang, pickToken: grammar.pickToken,
  answerMeaning: grammar.answerMeaning, nextMeaningQ: grammar.nextMeaningQ,
  answerQuiz: grammar.answerQuiz, nextQuiz: grammar.nextQuiz,
  setGuidePart: guide.setGuidePart, setGuidePlace: guide.setGuidePlace,
  openGuideTopic: guide.openGuideTopic, searchGuide: guide.searchGuide,
  setProfile: profile.setProfile, setAvatar: profile.setAvatar,
  exportBackup: backup.exportBackup, importBackup: backup.importBackup,
  syncNow: sync.syncNow, signInWith: sync.signInWith, signOut: sync.signOut,
  toggleVerifiedOnly: tabs.toggleVerifiedOnly,
  renderWordList: tabs.renderWordList, resetWordList: tabs.resetWordList, moreWords: tabs.moreWords,
});

// Test hook: lets tests/smoke.mjs read live app state (modules cannot be reached from outside otherwise).
window.__app = { store, mastery, grammar, backup, sync, study };

store.onSave(sync.scheduleSync);
registerTabs(tabs.tabs);

Verbs.init({
  progress: () => store.state.verbs,
  save: store.save,
  addXp: n => { store.state.xp += n; },
  chipsHtml: grammar.chipsHtml,
  rerender: () => showTab('grammar'),
  cheer: floatText,
  buzz,
  speakBtn,
});

document.querySelectorAll('nav button').forEach(b =>
  b.onclick = () => { if (b.dataset.t === 'practice') store.setSession(null); showTab(b.dataset.t); });

fetch('audio/index.json').then(r => r.json()).then(setAudioFiles).catch(() => {});

const DATA_FILES = ['words', 'sentences', 'examples', 'verified', 'guide'];
Promise.all(DATA_FILES.map(name => fetch(`data/${name}.json`).then(r => r.json())))
  .then(([words, sentences, examples, verified, guide]) => {
    store.setData({ words, sentences, examples, guideData: guide, approved: verified.approved });
    showTab('learn');
    sync.syncNow().then(() => showTab(document.querySelector('nav .on').dataset.t));
  });

navigator.storage?.persist?.(); // ask the browser not to evict saved progress
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
