const SHELL_CACHE = 'gadgetos-pwa-shell-v2';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa-icons/icon-192.png',
  '/pwa-icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('gadgetos-pwa-shell-') && k !== SHELL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheablePwaRequest(url, request) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (url.hostname.includes('googleapis.com')) return false;

  if (request.mode === 'navigate') return true;
  if (url.pathname === '/manifest.webmanifest') return true;
  if (url.pathname.startsWith('/assets/')) return true;
  if (url.pathname.startsWith('/pwa-icons/')) return true;
  if (url.pathname.startsWith('/pwa/')) return true;
  if (url.pathname.startsWith('/api/v1/pwa/')) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (!isCacheablePwaRequest(url, req)) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches
            .open(SHELL_CACHE)
            .then((cache) => cache.put(req, clone))
            .catch(() => undefined);
        }
        return networkRes;
      })
      .catch(async () => {
        const cache = await caches.open(SHELL_CACHE);
        const directMatch = await cache.match(req);
        if (directMatch) return directMatch;

        if (req.mode === 'navigate') {
          const shellFallback = (await cache.match('/index.html')) || (await cache.match('/'));
          if (shellFallback) return shellFallback;
        }

        return new Response('Offline cache miss', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
  );
});
