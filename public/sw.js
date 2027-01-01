/* LifeOS service worker: offline-first app shell.
 *
 * - Static assets and visited pages are cached and served cache-first with a
 *   background refresh, so the app opens offline.
 * - API routes (/api/*) are never cached here: integration data is cached
 *   on-device in IndexedDB with provenance, not by the service worker.
 */
const VERSION = "lifeos-v2";
const SHELL = ["/", "/plan", "/resolutions", "/projects", "/apps", "/more", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).catch(() => undefined)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => undefined);
      if (cached) {
        void network; // refresh in the background
        return cached;
      }
      const res = await network;
      if (res) return res;
      // Offline and not cached: fall back to the app shell for navigations.
      if (req.mode === "navigate") return (await cache.match("/")) || Response.error();
      return Response.error();
    }),
  );
});
