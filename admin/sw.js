const CACHE_PREFIX = "arialayer-panel-offline-";
const CACHE = CACHE_PREFIX + "v1";
const OFFLINE_PAGE = "/admin/offline";
const OFFLINE_ASSETS = [
  "/portfolio-assets/panel.css",
  "/assets/vazirmatn-variable.woff2",
  "/assets/arialayer-mark.svg",
  "/assets/favicon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const files = [OFFLINE_PAGE, ...OFFLINE_ASSETS];
    await cache.addAll(files.map(path => new Request(path, {cache: "reload", credentials: "omit"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function fetchWithFallback(request, fallbackPath) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE);
    return (await cache.match(fallbackPath)) || Response.error();
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Authorization")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === "/admin/") {
    event.respondWith(fetchWithFallback(request, OFFLINE_PAGE));
  } else if (!url.search && OFFLINE_ASSETS.includes(url.pathname)) {
    event.respondWith(fetchWithFallback(request, url.pathname));
  }
});
