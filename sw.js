// Offline support. Network first (so updates show up straight away), cache as fallback.
// Bump VERSION whenever you change files.
const VERSION = 'ukmppd-v18';
const KEEP = [VERSION, 'ukmppd-practice']; // the opened practice sets stay when a new version arrives
const SHELL = [
  './', './index.html', './css/styles.css', './js/app.js', './js/schedule.js', './js/stats.js', './js/store.js', './js/medcards.js', './js/quiz.js', './js/practice-data.js', './js/practice.js', './js/config.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.pathname.includes('/api/')) return; // never cache API calls (planner database, Medcards)
  const cacheable = url.origin === location.origin || url.hostname.includes('fonts') || url.hostname.includes('jsdelivr');
  if (!cacheable) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: url.origin === location.origin }).then((r) => r || caches.match('./index.html')))
  );
});
