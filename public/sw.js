const CACHE = 'dinaro-v3';

// Cache the page's hashed JS/CSS first, then the page itself.
async function refreshShell() {
  const cache = await caches.open(CACHE);
  const response = await fetch('/', { cache: 'no-cache' });
  if (!response.ok) return;
  const html = await response.clone().text();
  const assets = [...new Set(html.match(/\/assets\/[^"']+/g) || [])];
  await cache.addAll(assets);
  await cache.put('/', response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(refreshShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function fromNetwork(request) {
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Open instantly from cache; an update is picked up on the next launch.
    const update = refreshShell().catch(() => undefined);
    event.waitUntil(update);
    event.respondWith(caches.match('/').then((cached) => cached || fetch(request)));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((cached) => cached || fromNetwork(request)));
    return;
  }

  event.respondWith(fromNetwork(request).catch(() => caches.match(request).then((c) => c || Response.error())));
});
