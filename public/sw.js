const CACHE_NAME = "shelter-sonara-shell-v1";
const CACHE_PREFIX = "shelter-sonara-";
const basePath = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const shellPaths = [`${basePath}/`, `${basePath}/catastrophes/`, `${basePath}/play/`, `${basePath}/join/`];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    let assets = [];
    try {
      const manifest = await fetch(`${basePath}/precache-manifest.json`, { cache: "no-store" });
      if (manifest.ok) assets = await manifest.json();
    } catch { /* The core routes are still cached below. */ }
    const paths = [...new Set([...shellPaths, ...assets])];
    await Promise.all(paths.map(async path => {
      try {
        const response = await fetch(path, { cache: "reload" });
        if (response.ok) await cache.put(path, response);
      } catch { /* One missing asset must not block installation. */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === `${basePath}/version.json` || url.pathname === `${basePath}/sw.js`) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return (await cache.match(request, { ignoreSearch: true })) || (await cache.match(`${basePath}/`)) || Response.error();
      }
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
