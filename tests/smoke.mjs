// Browser smoke test: node tests/smoke.mjs   (needs Chrome, Python 3 and node 22+)
// Starts its own local server and a fresh headless Chrome, and stops only those two.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const readVerbs = f => JSON.parse(readFileSync(new URL(`../public/data/verbs/${f}.json`, import.meta.url)));
const read = f => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url)));
const words = read('words'), examples = read('examples'), sentences = read('sentences'), guide = read('guide');
const guideItems = [...guide.topics.flatMap(t => t.sections.flatMap(s => s.ex || [])), ...guide.places.flatMap(p => p.phrases)];
const freePort = () => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));

const sitePort = await freePort(), cdpPort = await freePort();
const root = new URL('../public', import.meta.url).pathname; // the folder Netlify serves
const server = spawn('python3', ['-m', 'http.server', sitePort, '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'lu-'))}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const stop = () => { server.kill(); chrome.kill(); };

let ws, id = 0; const pending = {}, errors = [];
try {
  let targets;
  for (let i = 0; i < 40 && !targets; i++) { await wait(250); targets = await fetch(`http://127.0.0.1:${cdpPort}/json`).then(r => r.json()).catch(() => null); }
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id && pending[m.id]) pending[m.id](m.result ?? { result: { description: 'CDP error: ' + JSON.stringify(m.error) } });
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const run = async js => { const r = (await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true })).result; return r.value ?? r.description; };
  const load = async path => { await send('Page.navigate', { url: `http://localhost:${sitePort}/${path}` }); await wait(1500); };
  let failed = 0;
  const check = (name, ok, info = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : info); };
  await send('Runtime.enable'); await send('Page.enable');

  // The app's modules are private, so give the page getters for the few values these checks read.
  const expose = () => run(`Object.defineProperties(window, {
    words: { get: () => __app.store.words, configurable: true }, sentences: { get: () => __app.store.sentences, configurable: true },
    state: { get: () => __app.store.state, configurable: true }, grammar: { get: () => __app.store.grammar, configurable: true },
    pool: { value: __app.mastery.pool, configurable: true }, meaningView: { value: __app.grammar.meaningView, configurable: true },
    mergeStates: { value: __app.sync.mergeStates, configurable: true }, sanitizeState: { value: __app.backup.sanitizeState, configurable: true } })`);
  await load(''); await run('localStorage.clear()'); await load(''); await expose();
  check('app loads all the data', await run('words.length') === words.length && await run('sentences.length') === sentences.length);

  await run("showTab('words')");
  const shown = Math.min(50, words.length);
  check('word bank pages 50 at a time', await run("document.querySelectorAll('.card.word').length") === shown);
  check('"Show more" count is right', (await run("document.querySelector('#view').innerText")).toLowerCase().includes(`show more (${words.length - shown} left)`));
  await run("document.querySelector('#search').value='where'; resetWordList()");
  check('search finds a word', await run("document.querySelectorAll('.card.word').length") >= 1);

  const css = readFileSync(new URL('../public/css/style.css', import.meta.url), 'utf8');
  const noColor = [...new Set(words.map(w => w.pos))].filter(p => !css.includes(`.pos-${p}`));
  check('every part of speech has a color', noColor.length === 0, noColor.join(','));

  await run("showTab('grammar')");
  check('sync merge keeps the card with more answers and the max XP', await run(`(() => {
    const c = (r, w) => ({ box: 1, due: 0, right: r, wrong: w, miss: false });
    const a = { cards: { x: c(5, 0), y: c(1, 0) }, xp: 10, updated: 2 };
    const b = { cards: { x: c(1, 0), z: c(2, 0) }, xp: 30, updated: 1 };
    const m = mergeStates(a, b);
    return m.cards.x.right === 5 && !!m.cards.y && !!m.cards.z && m.xp === 30 && m.updated === 2;
  })()`));

  // Meaning quiz: 4 distinct options, one correct, and after answering every word shows its part of speech.
  let meaningOk = true;
  for (let i = 0; i < 40; i++) {
    await run('meaningView()');
    meaningOk = meaningOk && await run('grammar.m.options.length === 4 && new Set(grammar.m.options.map(o => o.id)).size === 4');
    await run('answerMeaning(grammar.m.correct)');
    meaningOk = meaningOk && await run("document.querySelectorAll('#view .chip .posname').length === grammar.m.s[grammar.lang].tokens.length && document.querySelector('#view .card.right') !== null");
    await run('nextMeaningQ()');
  }
  check('meaning quiz: 40 questions, word jobs shown after answering', meaningOk);
  await run("setMode('quiz')");
  let quizOk = true;
  const kinds = new Set();
  for (let i = 0; i < 200; i++) {
    quizOk = quizOk && await run('grammar.q.options.length >= 2 && new Set(grammar.q.options).size === grammar.q.options.length && grammar.q.options.includes(grammar.q.correct)');
    kinds.add(await run('grammar.q.kind'));
    await run('answerQuiz(0)'); await run('nextQuiz()');
  }
  check('grammar quiz runs 200 questions with valid options', quizOk);
  check('grammar quiz uses at least 6 question kinds', kinds.size >= 6, [...kinds].join(','));

  // Verbs mode: every mode renders, answers are recorded, and a bad answer is remembered.
  await run("setMode('verbs')"); await wait(800);
  check('verbs mode shows answer buttons', await run("document.querySelectorAll('#view button[onclick^=\"Verbs.answer\"]').length") >= 3);
  let verbsOk = true;
  for (const m of ['scenario', 'identify', 'target']) {
    await run(`Verbs.setMode('${m}')`);
    for (let i = 0; i < 20; i++) {
      verbsOk = verbsOk && await run("document.querySelectorAll('#view button[onclick^=\"Verbs.answer\"]').length >= 3");
      await run('Verbs.answer(0)'); await run('Verbs.next()');
    }
  }
  check('verbs mode runs 60 questions in all three modes', verbsOk);
  check('verbs progress is saved', await run("Object.keys(state.verbs.patterns).length > 0 && state.verbs.modes.target.right + state.verbs.modes.target.wrong === 20"));

  // Practice flow through real clicks: the onclick attributes must reach the module functions.
  await run("showTab('learn'); [...document.querySelectorAll('#view .btn')].find(b => b.textContent.includes('Practice')).click()");
  await run("[...document.querySelectorAll('#view .btn')].find(b => b.textContent.includes('Learn 5 new words')).click()"); // a fresh save has nothing due
  check('Practice button opens a session of new words', await run("!!document.querySelector('#view .flash')"));
  await run("document.querySelector('#view .flash').click()");
  check('tapping the card reveals the answer', await run("!!document.querySelector('#view .answer')"));
  const before = await run('Object.keys(state.cards).length');
  await run("[...document.querySelectorAll('#view .btn')].find(b => b.textContent === 'Got it').click()");
  check('Got it records the answer', await run('Object.keys(state.cards).length') === before + 1 || await run('state.goalCount') >= 1);
  await run("showTab('words'); document.querySelector('#view .btn.grey').click()");
  check('Show more adds a page of words', await run("document.querySelectorAll('.card.word').length") === Math.min(100, words.length));
  await run("showTab('practice')");
  check('practice tab renders', (await run("document.querySelector('#view').innerText")).length > 20);
  await run("showTab('learn')");
  check('learn tab renders', (await run("document.querySelector('#view').innerText")).length > 20);
  // Guide tab: data is complete, topics open, phrases filter by place and search.
  const ids = guideItems.map(x => x.id);
  check('guide ids are unique and safe', new Set(ids).size === ids.length && ids.every(i => /^[a-z0-9]+$/.test(i)));
  check('guide items have every field', guideItems.every(x => ['en', 'ur', 'urTr', 'pa', 'paTr'].every(k => x[k]?.trim())));
  await run("showTab('guide')");
  check('guide lists every topic', await run("document.querySelectorAll('#view .card[onclick]').length") === guide.topics.length);
  await run(`openGuideTopic('${guide.topics[0].id}')`);
  check('guide topic shows its sections', await run("document.querySelectorAll('#view details').length") === guide.topics[0].sections.length);
  await run("setGuidePart('phrases')");
  const total = guide.places.reduce((n, p) => n + p.phrases.length, 0);
  check('guide phrases show all places', await run("document.querySelectorAll('#guide-list .example').length") === total);
  await run(`setGuidePlace('${guide.places[1].id}')`);
  check('guide place filter works', await run("document.querySelectorAll('#guide-list .example').length") === guide.places[1].phrases.length);
  await run("setGuidePlace('all'); searchGuide('zzzz')");
  check('guide search with no match says so', (await run("document.querySelector('#guide-list').innerText")).includes('No phrases match'));
  await run("searchGuide('')");

  // A hostile backup/cloud row must come out as plain numbers, known ids and no extra fields.
  const evil = await run(`(() => { const s = sanitizeState({ cards: { [words[0].id]: { box: '<img src=x onerror=1>', due: '9e999', right: {}, wrong: '5', miss: 'x' }, '<script>': { box: 1 } },
    xp: '<b>', profile: { name: '<img src=x onerror=alert(1)>' }, __proto__: { polluted: 1 }, evil: '<script>' }); return JSON.stringify(s); })()`);
  check('sanitizeState drops unknown ids and fields and coerces values', !evil.includes('<script>') && !evil.includes('evil') && !evil.includes('onerror=1') && JSON.parse(evil).cards[Object.keys(JSON.parse(evil).cards)[0]].wrong === 5, evil);
  check('sanitizeState rejects data with no cards', await run("(() => { try { sanitizeState({}); return false; } catch { return true; } })()"));
  check('sanitizeState does not pollute Object.prototype', await run("({}).polluted === undefined"));

  await run("showTab('profile')");
  check('profile tab renders', (await run("document.querySelector('#view').innerText")).includes('Verified'));

  await run("__app.store.verified.clear(); __app.store.verified.add('w:water'); toggleVerifiedOnly()");
  check('verified-only hides unapproved words', await run('pool().length') === 1);
  await run('toggleVerifiedOnly()');

  await load('review.html');
  const need = Object.values(examples).reduce((n, l) => n + l.length, 0) + words.length + sentences.length + readVerbs('forms').length
    - JSON.parse(readFileSync(new URL('../public/data/verified.json', import.meta.url))).approved.length; // approved items are skipped
  check('review page queues every word, example, sentence and verb form', await run('items.length') === need, `${await run('items.length')} vs ${need}`);

  check('no send-so-far button before any answer', !(await run("document.body.innerText")).includes('done so far'));
  await run('approve()');
  check('send-so-far button appears after one answer', (await run("document.body.innerText")).toLowerCase().includes("done so far (1)"));
  await run('sendSoFar()');
  check('send-so-far fills the results box', JSON.parse(await run("document.querySelector('#out').value")).approved.length === 1);

  check('no JavaScript errors', errors.length === 0, errors.join(' | '));
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exitCode = failed ? 1 : 0;
} finally { stop(); }
