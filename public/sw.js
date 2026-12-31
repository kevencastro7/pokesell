const CACHE = 'pokesell-v4';
const SHELL = [
  '/',
  '/shop.html',
  '/manifest.webmanifest',
  '/manifest-admin.webmanifest',
  '/pokesell.svg',
  '/pokesell-144.png',
  '/pokesell-192.png',
  '/pokesell-512.png',
  '/apple-touch-icon.png',
  '/pokesell-admin.svg',
  '/pokesell-admin-144.png',
  '/pokesell-admin-180.png',
  '/pokesell-admin-192.png',
  '/pokesell-admin-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) return;

  event.respondWith(fetch(request).then(response => {
    if (response.ok && url.origin === self.location.origin) {
      const copy = response.clone();
      void caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request).then(hit => hit || caches.match('/'))));
});
