const CACHE_NAME = 'sidur-v37';

const SHELL = [
  '/sidur/',
  '/sidur/index.html',
  '/sidur/css/style.css',
  '/sidur/js/api.js',
  '/sidur/js/storage.js',
  '/sidur/js/ui.js',
  '/sidur/js/version.js',
  '/sidur/js/export.js',
  '/sidur/js/app.js',
  '/sidur/favicon.svg',
  '/sidur/manifest.json',
  '/sidur/icons/icon-192.png',
  '/sidur/icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      // Cache each file individually — one failure won't abort the whole install
      Promise.all(
        SHELL.map(url =>
          cache.add(new Request(url, { cache: 'reload' })).catch(err =>
            console.warn('[SW] failed to cache', url, err)
          )
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Sefaria API — stale-while-revalidate; serve cache immediately, refresh in background
  if (url.hostname === 'www.sefaria.org') {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(request).then(cached => {
          if (cached) {
            fetch(request).then(res => { if (res.ok) cache.put(request, res.clone()); }).catch(() => {});
            return cached;
          }
          return fetch(request).then(res => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          });
        })
      )
    );
    return;
  }

  // App shell — cache-first; on network failure fall back to cached index.html
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(res => {
          if (res.ok) {
            caches.open(CACHE_NAME).then(c => c.put(request, res.clone()));
          }
          return res;
        }).catch(() =>
          // offline and not cached — serve the shell for navigation, 503 otherwise
          request.mode === 'navigate'
            ? caches.match('/sidur/index.html').then(r => r || caches.match('/sidur/'))
            : new Response('offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
        );
      })
    );
    return;
  }
});
