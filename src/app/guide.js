// Guide tab: read-only rules and phrases by place.

import { speakBtn } from './audio.js';
import { showTab } from './render.js';
import { guideData, guideUi } from './store.js';
import { esc, pick } from './util.js';

// ---------- Guide: rules and phrases to read and listen to (no quizzing) ----------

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

export function guideRulesView() {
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

export function guidePhrasesView() {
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

export function setGuidePart(part) { guideUi.part = part; showTab('guide'); }
export function openGuideTopic(id) { guideUi.topic = id; showTab('guide'); window.scrollTo(0, 0); }
export function setGuidePlace(id)  { guideUi.place = id; showTab('guide'); }
export function searchGuide(text)  { guideUi.q = text; document.querySelector('#guide-list').innerHTML = guidePhraseList(); }
