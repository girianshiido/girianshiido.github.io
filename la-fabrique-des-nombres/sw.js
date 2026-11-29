"use strict";

const CACHE_PREFIX = "fabrique-nombres-shell-";
const SHELL_CACHE = CACHE_PREFIX + "5";
const scope = self.registration.scope;
const shell = new URL("index.html", scope).href;
const resources = [
  "index.html", "style.css?v=5", "engine.js?v=5", "game.js?v=5",
  "network.js?v=5", "app.js?v=5", "atelier.webp", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "sound.js?v=5",
  "audio/lampes-de-veille.mp3", "audio/les-convoyeurs.mp3", "audio/relais-de-cuivre.mp3"
].map(path => new URL(path, scope).href);
const managed = new Set(resources);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(
    resources.map(url => new Request(url, { cache: "reload" }))
  )));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== SHELL_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data === "FABRIQUE_ACTIVATE") event.waitUntil(self.skipWaiting());
});

async function navigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok) return response;
  } catch {
    // The full app shell remains available without a network connection.
  } finally {
    clearTimeout(timeout);
  }
  return await cache.match(shell) || Response.error();
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  if (request.mode === "navigate") {
    event.respondWith(navigation(request));
  } else if (managed.has(request.url)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async cache => await cache.match(request) || fetch(request)));
  }
});
