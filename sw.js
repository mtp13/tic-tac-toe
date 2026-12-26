const CACHE_PREFIX = "tictactoe-cache-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const PRECACHE_URLS = [
  "./",
  "index.html",
  "app.js",
  "scene/board.js",
  "scene/effects.js",
  "scene/geometry.js",
  "scene/materials.js",
  "scene/passes.js",
  "scene/pieces.js",
  "scene/post.js",
  "scene/scene.js",
  "scene/shade.js",
  "scene/textures.js",
  "scene/themes.js",
  "vendor/three.module.min.js",
  "style.css",
  "reset.css",
  "manifest.webmanifest",
  "favicon.png",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
];

if (
  typeof self !== "undefined" &&
  typeof self.addEventListener === "function"
) {
  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.addAll(PRECACHE_URLS))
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
              .filter(
                (key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME,
              )
              .map((key) => caches.delete(key)),
          ),
        )
        .then(() => self.clients.claim()),
    );
  });

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            if (request.mode === "navigate") {
              return caches
                .match("./")
                .then((response) => response || caches.match("index.html"));
            }
            return Response.error();
          }),
        ),
    );
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PRECACHE_URLS,
  };
}
