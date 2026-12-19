const CACHE_NAME = "maison-shell-v2";
const APP_ROOT = new URL("./", self.location.href).href;
const PRECACHE_ASSETS = __PRECACHE_ASSETS__;
const APP_SHELL = [
  APP_ROOT,
  new URL("manifest.webmanifest", APP_ROOT).href,
  new URL("app-icon.svg", APP_ROOT).href,
  new URL("model_metrics.json", APP_ROOT).href,
  ...PRECACHE_ASSETS.map((asset) => new URL(asset, APP_ROOT).href),
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("maison-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.includes("/api/")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) =>
          caches.open(CACHE_NAME).then((cache) => {
            if (!response.ok) return response;
            return cache.put(APP_ROOT, response.clone()).then(() => response);
          }),
        )
        .catch(() => caches.match(APP_ROOT)),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) =>
          caches.open(CACHE_NAME).then((cache) => {
            if (!response.ok) return response;
            return cache.put(request, response.clone()).then(() => response);
          }),
        ),
    ),
  );
});
