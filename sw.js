// Service worker : garde tous les fichiers de l'app en cache pour qu'elle marche sans réseau.
// À CHAQUE MODIFICATION D'UN FICHIER : augmenter VERSION, sinon les appareils garderont l'ancienne version.
const VERSION = 'moncaddie-v1';

const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './js/app.js',
  './js/data/analysis.js',
  './js/data/model.js',
  './js/data/play.js',
  './js/data/repo.js',
  './js/data/store.js',
  './js/domain/advisor.js',
  './js/domain/coach.js',
  './js/domain/csv.js',
  './js/domain/dispersion.js',
  './js/domain/enums.js',
  './js/domain/geo.js',
  './js/domain/osm.js',
  './js/domain/scoring.js',
  './js/domain/sg.js',
  './js/domain/stats.js',
  './js/services/files.js',
  './js/services/gps.js',
  './js/services/overpass.js',
  './js/ui/components.js',
  './js/ui/dom.js',
  './js/ui/format.js',
  './js/ui/holemap.js',
  './js/ui/report.js',
  './js/ui/screens/analysis.js',
  './js/ui/screens/courses.js',
  './js/ui/screens/home.js',
  './js/ui/screens/play.js',
  './js/ui/screens/round.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('moncaddie-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // OpenStreetMap et autres sites : jamais mis en cache.
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (e) {
      // Hors ligne : toute page de l'app renvoie l'accueil.
      if (req.mode === 'navigate') return (await cache.match('./index.html')) ?? Response.error();
      throw e;
    }
  })());
});
