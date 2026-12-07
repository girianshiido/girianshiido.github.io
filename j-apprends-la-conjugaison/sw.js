const CACHE_PREFIX = 'j-apprends-la-conjugaison-';
const CACHE = CACHE_PREFIX + 'v7-20261207';
const CORE = [
  './', './index.html', './style.css', './jeu.js', './son.js', './pwa.js', './dialogue.js', './joueurs.js',
  './manifest.webmanifest', './niveaux-present.json', './niveaux-futur.json', './assets/dm-sans.woff2', './assets/dm-serif-display.woff2',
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
    const catalogs = await Promise.all(['present', 'futur'].map(async tense =>
      (await cache.match(absolute('./niveaux-' + tense + '.json'))).json()
    ));
    const questions = catalogs.flatMap(banks => Object.values(banks).flat());
    const files = [...new Set(questions.map(question => './assets/audio/' + question.audio[0]))];
    for (let index = 0; index < files.length; index += 8) {
      const missing = await Promise.all(files.slice(index, index + 8).map(async file => {
        const url = absolute(file);
        if (await cache.match(url)) return null;
        const existing = await caches.match(url);
        if (!existing) return file;
        await cache.put(url, existing);
        return null;
      }));
      const downloads = missing.filter(Boolean);
      if (downloads.length) await cacheAssets(downloads);
    }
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
