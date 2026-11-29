const CACHE_PREFIX = "j-apprends-ma-dictee-";
const CACHE = CACHE_PREFIX + "bbeb199b964a";
const SCOPE = self.registration.scope;
const PRECACHE = ["assets/index-BipXiECe.css","assets/index-CY_HLkEq.js","audio/dictee-6/adorer/mot.wav","audio/dictee-6/adorer/s1.wav","audio/dictee-6/adorer/s2.wav","audio/dictee-6/adorer/s3.wav","audio/dictee-6/auteur/mot.wav","audio/dictee-6/auteur/s1.wav","audio/dictee-6/auteur/s2.wav","audio/dictee-6/auteur/s3.wav","audio/dictee-6/autrice/mot.wav","audio/dictee-6/autrice/s1.wav","audio/dictee-6/autrice/s2.wav","audio/dictee-6/autrice/s3.wav","audio/dictee-6/avec/mot.wav","audio/dictee-6/avec/s1.wav","audio/dictee-6/avec/s2.wav","audio/dictee-6/bande-dessinee/mot.wav","audio/dictee-6/bande-dessinee/s1.wav","audio/dictee-6/bande-dessinee/s2.wav","audio/dictee-6/bande-dessinee/s3.wav","audio/dictee-6/bande-dessinee/s4.wav","audio/dictee-6/bande-dessinee/s5.wav","audio/dictee-6/betise/mot.wav","audio/dictee-6/betise/s1.wav","audio/dictee-6/betise/s2.wav","audio/dictee-6/betise/s3.wav","audio/dictee-6/bonbon/mot.wav","audio/dictee-6/bonbon/s1.wav","audio/dictee-6/bonbon/s2.wav","audio/dictee-6/bonbon/s3.wav","audio/dictee-6/caractere/mot.wav","audio/dictee-6/caractere/s1.wav","audio/dictee-6/caractere/s2.wav","audio/dictee-6/caractere/s3.wav","audio/dictee-6/caractere/s4.wav","audio/dictee-6/cote-divoire/mot.wav","audio/dictee-6/cote-divoire/s1.wav","audio/dictee-6/cote-divoire/s2.wav","audio/dictee-6/cote-divoire/s3.wav","audio/dictee-6/cote-divoire/s4.wav","audio/dictee-6/cousin/mot.wav","audio/dictee-6/cousin/s1.wav","audio/dictee-6/cousin/s2.wav","audio/dictee-6/cousin/s3.wav","audio/dictee-6/drole/mot.wav","audio/dictee-6/drole/s1.wav","audio/dictee-6/ecouter/mot.wav","audio/dictee-6/ecouter/s1.wav","audio/dictee-6/ecouter/s2.wav","audio/dictee-6/ecouter/s3.wav","audio/dictee-6/en/mot.wav","audio/dictee-6/en/s1.wav","audio/dictee-6/enfance/mot.wav","audio/dictee-6/enfance/s1.wav","audio/dictee-6/enfance/s2.wav","audio/dictee-6/enfant/mot.wav","audio/dictee-6/enfant/s1.wav","audio/dictee-6/enfant/s2.wav","audio/dictee-6/enfant/s3.wav","audio/dictee-6/feu/mot.wav","audio/dictee-6/feu/s1.wav","audio/dictee-6/feu/s2.wav","audio/dictee-6/fille/mot.wav","audio/dictee-6/fille/s1.wav","audio/dictee-6/fille/s2.wav","audio/dictee-6/fillette/mot.wav","audio/dictee-6/fillette/s1.wav","audio/dictee-6/fillette/s2.wav","audio/dictee-6/fillette/s3.wav","audio/dictee-6/frere/mot.wav","audio/dictee-6/frere/s1.wav","audio/dictee-6/frere/s2.wav","audio/dictee-6/grand-pere/mot.wav","audio/dictee-6/grand-pere/s1.wav","audio/dictee-6/grand-pere/s2.wav","audio/dictee-6/grand-pere/s3.wav","audio/dictee-6/habiter/mot.wav","audio/dictee-6/habiter/s1.wav","audio/dictee-6/habiter/s2.wav","audio/dictee-6/habiter/s3.wav","audio/dictee-6/histoire/mot.wav","audio/dictee-6/histoire/s1.wav","audio/dictee-6/histoire/s2.wav","audio/dictee-6/histoire/s3.wav","audio/dictee-6/parents/mot.wav","audio/dictee-6/parents/s1.wav","audio/dictee-6/parents/s2.wav","audio/dictee-6/parents/s3.wav","audio/dictee-6/passionner/mot.wav","audio/dictee-6/passionner/s1.wav","audio/dictee-6/passionner/s2.wav","audio/dictee-6/passionner/s3.wav","audio/dictee-6/petit/mot.wav","audio/dictee-6/petit/s1.wav","audio/dictee-6/petit/s2.wav","audio/dictee-6/petite/mot.wav","audio/dictee-6/petite/s1.wav","audio/dictee-6/petite/s2.wav","audio/dictee-6/peur/mot.wav","audio/dictee-6/peur/s1.wav","audio/dictee-6/peur/s2.wav","audio/dictee-6/raconter/mot.wav","audio/dictee-6/raconter/s1.wav","audio/dictee-6/raconter/s2.wav","audio/dictee-6/raconter/s3.wav","audio/dictee-6/rien/mot.wav","audio/dictee-6/rien/s1.wav","audio/dictee-6/se-disputer/mot.wav","audio/dictee-6/se-disputer/s1.wav","audio/dictee-6/se-disputer/s2.wav","audio/dictee-6/se-disputer/s3.wav","audio/dictee-6/se-disputer/s4.wav","audio/dictee-6/se-retrouver/mot.wav","audio/dictee-6/se-retrouver/s1.wav","audio/dictee-6/se-retrouver/s2.wav","audio/dictee-6/se-retrouver/s3.wav","audio/dictee-6/se-retrouver/s4.wav","audio/dictee-6/singe/mot.wav","audio/dictee-6/singe/s1.wav","audio/dictee-6/singe/s2.wav","audio/dictee-6/soir/mot.wav","audio/dictee-6/soir/s1.wav","audio/dictee-6/soir/s2.wav","audio/dictee-6/temps/mot.wav","audio/dictee-6/temps/s1.wav","audio/dictee-6/temps/s2.wav","audio/dictee-6/tout/mot.wav","audio/dictee-6/tout/s1.wav","audio/dictee-6/vie/mot.wav","audio/dictee-6/vie/s1.wav","audio/dictee-6/vie/s2.wav","audio/dictee-6/vieux/mot.wav","audio/dictee-6/vieux/s1.wav","audio/lettres/100.wav","audio/lettres/101.wav","audio/lettres/102.wav","audio/lettres/103.wav","audio/lettres/104.wav","audio/lettres/105.wav","audio/lettres/108.wav","audio/lettres/109.wav","audio/lettres/110.wav","audio/lettres/111.wav","audio/lettres/112.wav","audio/lettres/114.wav","audio/lettres/115.wav","audio/lettres/116.wav","audio/lettres/117.wav","audio/lettres/118.wav","audio/lettres/120.wav","audio/lettres/232.wav","audio/lettres/233.wav","audio/lettres/234.wav","audio/lettres/244.wav","audio/lettres/97.wav","audio/lettres/98.wav","audio/lettres/99.wav","credits.html","favicon.svg","icon-192.png","icon-512.png","illustrations/dictee-6/adorer.webp","illustrations/dictee-6/auteur.webp","illustrations/dictee-6/autrice.webp","illustrations/dictee-6/avec.webp","illustrations/dictee-6/bande-dessinee.webp","illustrations/dictee-6/betise.webp","illustrations/dictee-6/bonbon.webp","illustrations/dictee-6/caractere.webp","illustrations/dictee-6/cote-divoire.webp","illustrations/dictee-6/cousin.webp","illustrations/dictee-6/drole.webp","illustrations/dictee-6/ecouter.webp","illustrations/dictee-6/en.webp","illustrations/dictee-6/enfance.webp","illustrations/dictee-6/enfant.webp","illustrations/dictee-6/feu.webp","illustrations/dictee-6/fille.webp","illustrations/dictee-6/fillette.webp","illustrations/dictee-6/frere.webp","illustrations/dictee-6/grand-pere.webp","illustrations/dictee-6/habiter.webp","illustrations/dictee-6/histoire.webp","illustrations/dictee-6/parents.webp","illustrations/dictee-6/passionner.webp","illustrations/dictee-6/petit.webp","illustrations/dictee-6/petite.webp","illustrations/dictee-6/peur.webp","illustrations/dictee-6/raconter.webp","illustrations/dictee-6/rien.webp","illustrations/dictee-6/se-disputer.webp","illustrations/dictee-6/se-retrouver.webp","illustrations/dictee-6/singe.webp","illustrations/dictee-6/soir.webp","illustrations/dictee-6/temps.webp","illustrations/dictee-6/tout.webp","illustrations/dictee-6/vie.webp","illustrations/dictee-6/vieux.webp","index.html","manifest.webmanifest"].map((file) => new URL(file, SCOPE).href);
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
