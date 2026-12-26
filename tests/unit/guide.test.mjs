// Guide tab: rules, phrases by place, search, and HTML escaping.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, bootApp, data } from '../helpers/env.mjs';

const env = installDom();
const { store } = await bootApp(env);
const guide = await import('../../src/app/guide.js');
const ui = store.guideUi;
const count = (html, re) => (html.match(re) || []).length;
beforeEach(() => { Object.assign(ui, { part: 'rules', topic: null, place: 'all', q: '' }); store.setData({ words: data.words, sentences: data.sentences, examples: data.examples, guideData: data.guide, approved: data.approved }); });

test('rules: lists every topic with its section count', () => {
  const html = guide.guideRulesView();
  assert.equal(count(html, /openGuideTopic\('/g), data.guide.topics.length);
  for (const t of data.guide.topics) assert.ok(html.includes(`${t.sections.length} sections`));
});

test('opening a topic shows all its sections; only the first is expanded', () => {
  const t = data.guide.topics[0];
  guide.openGuideTopic(t.id);
  const html = guide.guideRulesView();
  assert.equal(count(html, /<details/g), t.sections.length);
  assert.equal(count(html, /<details[^>]* open>/g) + count(html, /<details[^>]*open >/g), 1);
  assert.match(html, /openGuideTopic\(null\)/, 'there is a way back');
});

test('an unknown topic id falls back to the topic list', () => {
  ui.topic = 'nope';
  assert.equal(count(guide.guideRulesView(), /openGuideTopic\('/g), data.guide.topics.length);
});

test('phrases: all places by default, one place when picked', () => {
  const total = data.guide.places.reduce((n, p) => n + p.phrases.length, 0);
  assert.equal(count(guide.guidePhrasesView(), /class="example"/g), total);
  const p = data.guide.places[1];
  guide.setGuidePlace(p.id);
  assert.equal(count(guide.guidePhrasesView(), /class="example"/g), p.phrases.length);
});

test('search matches English, transliteration and script, ignores case, and can find nothing', () => {
  const ph = data.guide.places[0].phrases[0];
  for (const needle of [ph.en, ph.en.toUpperCase(), ph.urTr, ph.paTr, ph.ur, ph.pa]) {
    guide.searchGuide(needle);
    assert.ok(env.el('#guide-list').innerHTML.includes('class="example"'), `no hit for ${needle}`);
  }
  guide.searchGuide('zzzzqqq');
  assert.match(env.el('#guide-list').innerHTML, /No phrases match/);
  guide.searchGuide('   '); // blank = everything
  assert.ok(env.el('#guide-list').innerHTML.includes('class="example"'));
});

test('guide content is HTML-escaped (a hostile phrase cannot inject markup)', () => {
  store.setData({ words: data.words, sentences: [], examples: {}, approved: [], guideData: {
    topics: [{ id: 't', title: '<img src=x onerror=1>', blurb: '<b>', sections: [{ h: '<script>', text: '<i>', table: { head: ['<hx>'], rows: [['<cellx>']] }, ex: [{ id: 'a', en: '<en>', ur: '<ur>', urTr: '<utr>', pa: '<pa>', paTr: '<ptr>' }] }] }],
    places: [{ id: 'p', title: '<place>', phrases: [{ id: 'b', en: '<x>', ur: 'u', urTr: 'ut', pa: 'p', paTr: 'pt' }] }] } });
  ui.topic = 't';
  const html = guide.guideRulesView() + guide.guidePhrasesView();
  assert.ok(!/<img|<script|<en>|<cellx>|<hx>|<place>/.test(html), html);
  assert.match(html, /&lt;script&gt;/);
});

test('part switch re-renders the guide tab', () => {
  guide.setGuidePart('phrases');
  assert.match(env.view.innerHTML, /guide-search/);
  guide.setGuidePart('rules');
  assert.doesNotMatch(env.view.innerHTML, /guide-search/);
});
