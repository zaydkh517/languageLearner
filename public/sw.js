// Service worker: serves files from cache first so the app works offline.
// Bump CACHE whenever any listed file changes, or phones keep the old version.
const CACHE = 'learnurdu-29';
// Audio files are saved as they are first played, in a cache that survives version bumps.
const AUDIO_CACHE = 'learnurdu-audio';
const FILES = [
  './', 'index.html', 'review.html', 'manifest.webmanifest', 'icon.svg',
  'js/app.js', 'js/review.js', 'css/style.css',
  'fonts/fraunces.woff2', 'fonts/nunito.woff2',
  'data/words.json', 'data/sentences.json', 'data/examples.json', 'data/verified.json', 'data/guide.json',
  'data/verbs/verbs.json', 'data/verbs/patterns.json', 'data/verbs/forms.json', 'data/verbs/scenarios.json',
  'audio/index.json',
];

addEventListener('install', e =>
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));

// Delete caches from older versions.
addEventListener('activate', e =>
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))))));

addEventListener('fetch', e =>
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).pathname.includes('/audio/ur/')) {
      const copy = res.clone();
      caches.open(AUDIO_CACHE).then(c => c.put(e.request, copy));
    }
    return res;
  }))));
