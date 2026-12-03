const CACHE_PREFIX = 'j-apprends-la-conjugaison-';
const CACHE = CACHE_PREFIX + 'v5-20261203';
const CORE = [
  './', './index.html', './style.css', './jeu.js', './son.js', './pwa.js', './dialogue.js',
  './manifest.webmanifest', './niveaux.json', './assets/dm-sans.woff2', './assets/dm-serif-display.woff2',
  './assets/icone-180.png', './assets/icone-192.png', './assets/icone-512.png',
  ...['renard', 'lapin', 'hibou', 'chat', 'panda', 'ecureuil', 'herisson', 'ours', 'grenouille', 'cavalier']
    .map(avatar => './assets/' + avatar + '.webp'),
];
const absolute = path => new URL(path, self.registration.scope).href;
let warming;

async function cacheAssets(paths) {
  const cache = await caches.open(CACHE);
  await cache.addAll(paths.map(path => new Request(absolute(path), {cache: 'reload'})));
}

self.addEventListener('install', event => event.waitUntil(cacheAssets(CORE)));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

function prepareAudio() {
  warming ??= (async () => {
    const cache = await caches.open(CACHE);
    const banks = await (await cache.match(absolute('./niveaux.json'))).json();
    const files = [...new Set(Object.values(banks).flat().map(question => './assets/audio/' + question.audio[0]))];
    const missing = (await Promise.all(files.map(async file => await cache.match(absolute(file)) ? null : file))).filter(Boolean);
    for (let index = 0; index < missing.length; index += 5) await cacheAssets(missing.slice(index, index + 5));
  })().finally(() => {warming = null;});
  return warming;
}

self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') {
    event.waitUntil(prepareAudio().then(() => self.skipWaiting(), () => event.source?.postMessage('UPDATE_FAILED')));
  }
  if (event.data === 'PREPARE_OFFLINE') {
    event.waitUntil(prepareAudio().then(() => event.source?.postMessage('OFFLINE_READY'), () => {}));
  }
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (event.request.mode === 'navigate') {
      return (await cache.match(absolute('./index.html'))) ?? fetch(event.request);
    }
    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok && new URL(event.request.url).pathname.endsWith('.mp3')) {
      await cache.put(event.request, response.clone()).catch(() => {});
    }
    return response;
  })());
});
