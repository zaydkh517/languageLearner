// Shared setup for unit tests: a fake browser (DOM, localStorage, fetch) around the REAL app modules,
// plus the real data files. Import this first, then `await import('../../src/app/...')`.
// node --test runs every file in its own process, so module state never leaks between files.
import { readFileSync } from 'node:fs';

process.env.TZ = 'America/New_York'; // fixed zone so day-boundary tests are repeatable

const root = new URL('../../', import.meta.url);
export const readJson = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
export const readText = path => readFileSync(new URL(path, root), 'utf8');

export const data = {
  words: readJson('public/data/words.json'),
  sentences: readJson('public/data/sentences.json'),
  examples: readJson('public/data/examples.json'),
  guide: readJson('public/data/guide.json'),
  approved: readJson('public/data/verified.json').approved,
};

// A bare element: remembers what the app writes to it and lets tests set .value.
const makeElement = () => ({
  innerHTML: '', innerText: '', textContent: '', value: '', hidden: false, dataset: {}, style: { setProperty() {} },
  classList: { toggle() {}, add() {}, remove() {} }, focus() {}, append() {}, click() {},
});

// Installs the globals the app expects. Returns handles for tests to read and control.
export function installDom({ storage = {}, fetchImpl } = {}) {
  const elements = new Map(); // one element per CSS selector, so view.innerHTML can be read back
  const el = sel => { if (!elements.has(sel)) elements.set(sel, makeElement()); return elements.get(sel); };
  const alerts = [], fetchCalls = [], timeouts = [];
  const fetchDefault = async () => { throw new Error('unexpected fetch'); };
  let impl = fetchImpl || fetchDefault;

  globalThis.localStorage = {
    getItem: k => storage[k] ?? null,
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: k => { delete storage[k]; },
  };
  globalThis.fetch = async (url, opts) => { fetchCalls.push({ url, opts }); return impl(url, opts); };
  globalThis.window = globalThis;
  globalThis.scrollTo = () => {};
  globalThis.location = { origin: 'http://localhost', search: '' };
  globalThis.alert = msg => alerts.push(msg);
  globalThis.matchMedia = () => ({ matches: true }); // reduced motion: effects draw nothing
  globalThis.document = {
    querySelector: el,
    querySelectorAll: () => [],
    createElement: () => makeElement(),
    documentElement: el('html'),
    body: el('body'),
  };
  return {
    storage, el, alerts, fetchCalls, timeouts,
    view: el('#view'),
    setFetch: f => { impl = f; fetchCalls.length = 0; },
    reset() { for (const k of Object.keys(storage)) delete storage[k]; fetchCalls.length = 0; alerts.length = 0; impl = fetchImpl || fetchDefault; },
  };
}

// Loads the real data into the store and registers the real screens, like main.js does.
export async function bootApp(env) {
  const store = await import('../../src/app/store.js');
  const render = await import('../../src/app/render.js');
  const { tabs } = await import('../../src/app/tabs.js');
  render.registerTabs(tabs);
  store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved });
  return { store, render };
}

// A fresh card, for building saved states by hand.
export const card = (over = {}) => ({ box: 0, due: 0, right: 0, wrong: 0, miss: false, ...over });
export const blankState = () => ({ cards: {}, xp: 0, streak: 0, last: 0 });
