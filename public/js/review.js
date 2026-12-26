// Family review page: shows one unchecked item at a time, collects "looks right"
// or a correction, and sends the results back. Progress is saved on this device.
//
// Optional URL range: review.html?from=1&to=300 reviews only words ranked 1-300.

const KEY = 'learnurdu_review1';
const view = document.querySelector('#view');

let items = [];  // { key, html } still to review
let index = 0;
let results = loadResults();

// Saved answers from this device. If they are damaged, start fresh but keep the old text aside.
function loadResults() {
  const empty = { approved: [], fixes: [] };
  const raw = localStorage.getItem(KEY);
  if (raw === null) return empty;
  try {
    const saved = JSON.parse(raw);
    if (Array.isArray(saved?.approved) && Array.isArray(saved?.fixes)) return saved;
  } catch { /* falls through to the damaged-copy path */ }
  localStorage.setItem(KEY + '-damaged', raw);
  return empty;
}
const saveResults = () => localStorage.setItem(KEY, JSON.stringify(results));

// Item keys match the app: w:<word id>, e:<word id>:<n>, s:<sentence id>, v:<verb>|<pattern>|<subject>.

function wordHtml(w) {
  return `<small>WORD</small>
    <h2>${w.en}</h2><div>${w.pos}${w.note ? ' · ' + w.note : ''}</div>
    <div class="rv-pair">
      <div><small>Urdu</small><div class="ur" dir="rtl">${w.ur}</div><div class="tr">${w.urTr}</div></div>
      <div><small>Punjabi (Lahore)</small><div class="ur pa" dir="rtl">${w.pa}</div><div class="tr">${w.paTr}</div></div>
    </div>`;
}

function exampleHtml(e, w) {
  return `<small>EXAMPLE for "${w.en}"</small><h3>${e.en}</h3>
    <div class="rv-pair">
      <div><small>Urdu</small><div class="ur small" dir="rtl">${e.ur}</div><div class="tr">${e.urTr}</div></div>
      <div><small>Punjabi (Lahore)</small><div class="ur small pa" dir="rtl">${e.pa}</div><div class="tr">${e.paTr}</div></div>
    </div>`;
}

function sentenceHtml(s) {
  const parts = lang => lang.tokens.map(t => `${t[0]} (${t[1]}) = ${t[3]}, ${t[2]}`).join('<br>');
  return `<small>SENTENCE · ${s.type} · ${s.tense}</small><h3>${s.en}</h3>
    <div class="rv-pair">
      <div><small>Urdu</small><div class="ur small" dir="rtl">${s.ur.text}</div><div class="tr">${s.ur.tr}</div></div>
      <div><small>Punjabi (Lahore)</small><div class="ur small pa" dir="rtl">${s.pa.text}</div><div class="tr">${s.pa.tr}</div></div>
    </div>
    <details><summary>Word-by-word breakdown</summary>
      <p class="note">${parts(s.ur)}</p><p class="note">${parts(s.pa)}</p></details>`;
}

// One verb-challenge sentence (Urdu only), with its pattern and the word-by-word breakdown.
function formHtml(f, pattern, verb) {
  const text = i => f.tokens.map(t => t[i]).join(' ');
  return `<small>VERB FORM · ${pattern.name} · ${verb.tr} (${verb.en}) · subject: ${f.subject.replace('_', ' ')}</small>
    <div class="ur" dir="rtl">${text(0)}</div><div class="tr">${text(1)}</div>
    <details><summary>Word-by-word breakdown</summary>
      <p class="note">${f.tokens.map(t => `${t[0]} (${t[1]}) = ${t[3]}`).join('<br>')}</p></details>`;
}

// Everything not yet approved by the family and not already answered on this device.
function buildItems(words, examples, sentences, approved, verbData) {
  const params = new URLSearchParams(location.search);
  const from = +params.get('from') || 1;
  const to = +params.get('to') || Infinity;
  const answered = new Set([...approved, ...results.approved, ...results.fixes.map(f => f.key)]);
  const list = [];
  const add = (key, html) => { if (!answered.has(key)) list.push({ key, html }); };

  // ?verbs=1 reviews only the verb-challenge sentences; otherwise they come after everything else.
  const verbsOnly = params.get('verbs') === '1';
  if (!verbsOnly) words.forEach((w, n) => {
    if (n + 1 < from || n + 1 > to) return;
    add('w:' + w.id, wordHtml(w));
    (examples[w.id] || []).forEach((e, j) => add(`e:${w.id}:${j}`, exampleHtml(e, w)));
  });
  if (!verbsOnly && from === 1 && to === Infinity) sentences.forEach(s => add('s:' + s.id, sentenceHtml(s)));
  if (verbsOnly || (from === 1 && to === Infinity)) {
    const patterns = Object.fromEntries(verbData.patterns.map(p => [p.id, p]));
    const verbs = Object.fromEntries(verbData.verbs.map(v => [v.id, v]));
    for (const f of verbData.forms) add(`v:${f.verb}|${f.pattern}|${f.subject}`, formHtml(f, patterns[f.pattern], verbs[f.verb]));
  }
  return list;
}

function render() {
  const total = items.length;
  document.querySelector('#progress').textContent = index < total ? `${index + 1} / ${total}` : '';
  if (index >= total) return finish();

  view.innerHTML = `
    <p class="note">Is this correct and natural as people speak it in Lahore?</p>
    <div class="card">${items[index].html}</div>
    <div id="fixbox"></div>
    <div class="row">
      <button class="btn red" onclick="needsFix()">✗ Needs a fix</button>
      <button class="btn" onclick="approve()">✓ Looks right</button>
    </div>
    ${results.approved.length + results.fixes.length ? `
    <button class="btn ghost" onclick="sendSoFar()">Send what I've done so far (${results.approved.length + results.fixes.length})</button>
    <textarea id="out" rows="4" readonly hidden></textarea>` : ''}`;
}

// Send partial results without finishing the queue. Sending again later includes everything so far.
async function sendSoFar() {
  const box = document.querySelector('#out');
  box.value = JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...results });
  box.hidden = false;
  await sendResults();
}

function approve() {
  results.approved.push(items[index].key);
  saveResults(); index++; render();
}

function needsFix() {
  document.querySelector('#fixbox').innerHTML = `
    <textarea id="note" rows="3" placeholder="What is wrong? Type the correct version (any script is fine)."></textarea>
    <button class="btn" onclick="saveFix()">Save fix</button>`;
  document.querySelector('#note').focus();
}

function saveFix() {
  const note = document.querySelector('#note').value.trim();
  if (!note) return;
  results.fixes.push({ key: items[index].key, note });
  saveResults(); index++; render();
}

// Done: summarize and let the reviewer send the results back.
function finish() {
  const text = JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...results });
  view.innerHTML = `
    <div class="card">
      <h2>${items.length ? 'All done, thank you! 🎉' : 'Nothing left to review 🎉'}</h2>
      <p>${results.approved.length} looks right · ${results.fixes.length} need a fix</p>
    </div>
    <button class="btn" onclick="sendResults()">Send results</button>
    <p class="note">If sharing does not open, the text is copied. Paste it in a WhatsApp message.</p>
    <textarea id="out" rows="4" readonly></textarea>`;
  document.querySelector('#out').value = text;
}

async function sendResults() {
  const text = document.querySelector('#out').value;
  try { await navigator.clipboard.writeText(text); } catch { /* the box above still has it */ }
  if (navigator.share) navigator.share({ text }).catch(() => {});
}

Promise.all(['words', 'examples', 'sentences', 'verified', 'verbs/verbs', 'verbs/patterns', 'verbs/forms'].map(n =>
  fetch(`data/${n}.json`).then(r => r.json())
)).then(([words, examples, sentences, verified, verbs, patterns, forms]) => {
  items = buildItems(words, examples, sentences, verified.approved, { verbs, patterns, forms });
  render();
});
