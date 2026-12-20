// Cache-first so the app works offline; bump V when files change.
const V='z1',F=['./','index.html','app.js','style.css','data/words.json','icon.svg'];
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F))));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x))))));
addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
