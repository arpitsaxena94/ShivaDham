const CACHE_NAME = 'shiv-dham-v23';
const CORE_ASSETS = [
  '/', '/index.html', '/manifest.webmanifest', '/offline.html',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'
];
const LOCAL_THREE_ASSETS = [
  '/vendor/three/build/three.module.js',
  '/vendor/three/examples/jsm/controls/OrbitControls.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    // The Docker image supplies these files locally. Cache them when present;
    // missing local assets must not prevent the PWA shell from installing.
    await Promise.allSettled(LOCAL_THREE_ASSETS.map(async path => {
      try {
        const response = await fetch(path, {cache:'reload'});
        if (response.ok) await cache.put(path, response.clone());
      } catch (_) {}
    }));
    const localEngineReady = (await Promise.all(LOCAL_THREE_ASSETS.map(path => cache.match(path)))).every(Boolean);
    // Optional CDN fallback only when this is a non-Docker/static preview.
    if (!localEngineReady) {
      const cdnAssets = [
        'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
        'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js',
        'https://unpkg.com/three@0.160.0/build/three.module.js',
        'https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js'
      ];
      await Promise.allSettled(cdnAssets.map(async url => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        try {
          const response = await fetch(url, {mode:'cors', cache:'no-cache', signal:controller.signal});
          if (response.ok && response.type !== 'opaque') await cache.put(url, response.clone());
        } catch (_) {}
        finally { clearTimeout(timeoutId); }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('shiv-dham-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    const isThreeCdn = (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com') && url.pathname.includes('/three@0.160.0/');
    if (!isThreeCdn) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
      return response;
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(CACHE_NAME);
        cache.put('/index.html', response.clone()).catch(() => {});
        return response;
      } catch (_) {
        return (await caches.match('/index.html')) || (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (_) {
      return new Response('Offline', {status:503,statusText:'Offline'});
    }
  })());
});
