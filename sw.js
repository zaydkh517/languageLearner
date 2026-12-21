// Service worker: serves files from cache first so the app works offline.
// Bump CACHE whenever any listed file changes, or phones keep the old version.
const CACHE = 'learnurdu-4';
const FILES = ['./', 'index.html', 'app.js', 'style.css', 'data/words.json', 'data/sentences.json', 'data/examples.json', 'data/verified.json', 'review.html', 'review.js', 'icon.svg'];

addEventListener('install', e =>
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));

// Delete caches from older versions.
addEventListener('activate', e =>
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))));

addEventListener('fetch', e =>
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request))));
