/* Service worker offline-first.
   - Shell: cache-first. Cambia VERSION para publicar cambios (lo hace scripts/optimizar_imagenes.py).
   - Láminas y miniaturas: stale-while-revalidate, en una caché que sobrevive a las versiones. */
const VERSION = '511c505361';
const SHELL = `canariadex-shell-${VERSION}`;
const ART = 'canariadex-art';      // el mismo nombre que en js/app.js
// En el Mac (servidor local) manda lo del disco; la caché solo entra si el servidor está apagado
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

const SHELL_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/app.css',
  'js/silhouettes.js',
  'js/storage.js',
  'js/animacion.js',
  'js/vitrina.js',
  'js/descubrir.js',
  'js/identificar.js',
  'js/comparar.js',
  'js/app.js',
  'data/especies.json',
  'data/identificacion.json',
  'data/fichas.json',
  'assets/icons/icon-192.png',
  'assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL)
      .then(cache => cache.addAll(SHELL_FILES.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('canariadex-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
  if (hit) return hit;
  return fetch(request);
}

async function networkFirst(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) {
      const art = new URL(request.url).pathname.includes('/assets/');
      (await caches.open(art ? ART : SHELL)).put(request, response.clone());
    }
    return response;
  } catch (error) {
    const hit = await caches.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (hit) return hit;
    throw error;
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(ART);
  const hit = await cache.match(event.request);
  const update = fetch(event.request, { cache: 'no-cache' }).then(response => {
    if (response.ok) return cache.put(event.request, response.clone()).then(() => response);
    return response;
  });
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return hit;
  }
  return update;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.searchParams.has('watch')) return;   // consulta periódica en local: directa al servidor

  if (url.origin !== location.origin) return;

  if (LOCAL) {
    event.respondWith(networkFirst(request));
  } else if (url.pathname.includes('/assets/especies/') || url.pathname.includes('/assets/thumbs/')) {
    event.respondWith(staleWhileRevalidate(event));
  } else {
    event.respondWith(cacheFirst(request, SHELL));
  }
});
