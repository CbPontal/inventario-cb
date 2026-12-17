/* Inventário CB Pontal — cache somente do shell estático. */
const CACHE_PREFIX = 'inventario-cb-supabase-beta-shell-';
const CACHE_VERSION = '2026-12-17-voltar-android-03';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const APP_BASE = new URL('./', self.registration.scope);

const SHELL_FILES = [
  'index.html',
  'app.html',
  'scanner.html',
  'manifest.json',
  'supabase-config.js',
  'pwa-register.js',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

const CACHEABLE_STATIC_FILES = new Set([
  'manifest.json',
  'supabase-config.js',
  'pwa-register.js',
  'icons/icon-192.png',
  'icons/icon-512.png'
]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL_FILES.map(file => new URL(file, APP_BASE).href));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_BASE.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // Revalida cada navegação: registros e IDs no query string nunca vêm do cache.
        return await fetch(request, { cache: 'no-store' });
      } catch (error) {
        const cachedPage = url.pathname.endsWith('/scanner.html')
          ? 'scanner.html'
          : url.pathname.endsWith('/app.html') ? 'app.html' : 'index.html';
        return (await caches.match(new URL(cachedPage, APP_BASE).href)) || Response.error();
      }
    })());
    return;
  }

  const relativePath = url.pathname.slice(APP_BASE.pathname.length);
  if (!CACHEABLE_STATIC_FILES.has(relativePath)) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-store' });
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return (await caches.match(request)) || Response.error();
    }
  })());
});
