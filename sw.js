/* Creolingo Pirata — Service Worker offline-first v5 */
const CACHE_NAME = "creolingo-pirata-v5";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./cards.js",
  "./gen0.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon.svg"
];

const OPTIONAL_ASSETS = [
  "./assets/tavole/tavola-1.jpg",
  "./assets/tavole/tavola-2.jpg",
  "./assets/tavole/tavola-3.jpg",
  "./assets/tavole/tavola-4.jpg",
  "./assets/tavole/tavola-5.jpg",
  "./assets/tavole/tavola-1.png",
  "./assets/tavole/tavola-2.png",
  "./assets/tavole/tavola-3.png",
  "./assets/tavole/tavola-4.png",
  "./assets/tavole/tavola-5.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    await Promise.allSettled(
      OPTIONAL_ASSETS.map(async (url) => {
        try {
          const res = await fetch(url, { cache: "no-cache" });
          if (res.ok) await cache.put(url, res);
        } catch (_) {
          // Risorsa opzionale non ancora presente
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response && response.ok && new URL(event.request.url).origin === self.location.origin) {
        cache.put(event.request, response.clone());
      }
      return response;
    } catch (_) {
      return new Response("Risorsa offline non disponibile.", { status: 503 });
    }
  })());
});
