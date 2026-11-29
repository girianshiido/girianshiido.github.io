const CACHE_PREFIX = "j-apprends-ma-dictee-";
const CACHE = CACHE_PREFIX + "__BUILD__";
const SCOPE = self.registration.scope;
const PRECACHE = __PRECACHE__.map((file) => new URL(file, SCOPE).href);
const PRECACHED_URLS = new Set(PRECACHE);
const HOME = new URL("index.html", SCOPE).href;
const ROOT_PATH = new URL(SCOPE).pathname;
const HOME_PATH = new URL(HOME).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (let i = 0; i < PRECACHE.length; i += 20) {
      await cache.addAll(PRECACHE.slice(i, i + 20).map((url) => new Request(url, { cache: "reload" })));
    }
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "APPLY_UPDATE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const oldCaches = await caches.keys();
    await Promise.all(oldCaches.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function respond(request) {
  const cache = await caches.open(CACHE);
  if (request.mode === "navigate") {
    const url = new URL(request.url);
    const file = url.pathname === ROOT_PATH || url.pathname === HOME_PATH ? HOME : request.url;
    return await cache.match(file) ?? fetch(request);
  }
  const cached = await cache.match(request.url);
  if (!cached) return fetch(request);

  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range) return cached;
  const buffer = await cached.arrayBuffer();
  const start = Number(range[1]);
  const end = range[2] ? Math.min(Number(range[2]), buffer.byteLength - 1) : buffer.byteLength - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${buffer.byteLength}` } });
  return new Response(buffer.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": cached.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${buffer.byteLength}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(SCOPE)) return;
  if (request.mode === "navigate" || PRECACHED_URLS.has(request.url)) {
    event.respondWith(respond(request));
  }
});
