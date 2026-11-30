// Bump this version whenever a published application file changes.
const CACHE = 'autodictee-pwa-v10';
const ROOT = new URL('./', self.location.href);
const INDEX = new URL('assets/voix/index.json', ROOT).href;
const FILES = ['./','index.html','style.css','app.js','pwa.js','dictations.json','manifest.webmanifest','assets/atelier.webp','assets/le-vote.webp','assets/le-petit-prince.webp','assets/icon-192.png','assets/icon-512.png','assets/apple-touch-icon.png'];
self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const index=await fetch(INDEX,{cache:'reload'});
    if(!index.ok)throw Error('Catalogue audio indisponible.');
    const packs=await index.clone().json();
    const tracks=packs.slow?[packs,packs.slow]:[packs];
    const assets=tracks.flatMap(track=>[track.letters,...Object.values(track.dictations)].map(pack=>pack.file));
    await cache.addAll([...FILES,...assets].map(path=>new Request(new URL(path,ROOT),{cache:'reload'})));
    await cache.put(INDEX,index);
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('autodictee-pwa-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname))return;
  const canonical=new URL(url);canonical.search='';canonical.hash='';
  const catalog=url.pathname===new URL('dictations.json',ROOT).pathname;
  const refreshIndex=canonical.href===INDEX&&url.searchParams.has('actualiser');
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const saved=await cache.match(canonical.href);
    // Keep the installed shell and voices together until the user applies an update.
    if(saved&&!catalog&&!refreshIndex)return saved;
    try {
      const response=await fetch(event.request);
      if(response.ok&&response.status===200)await cache.put(canonical.href,response.clone());
      return response;
    } catch(error) {
      if(saved&&refreshIndex)return saved;
      if(saved&&catalog){
        const headers=new Headers(saved.headers);headers.set('X-Autodictee-Offline','1');
        return new Response(saved.body,{status:saved.status,statusText:saved.statusText,headers});
      }
      if(event.request.mode==='navigate'){
        const home=await cache.match(ROOT.href);
        if(home)return home;
      }
      throw error;
    }
  })());
});
