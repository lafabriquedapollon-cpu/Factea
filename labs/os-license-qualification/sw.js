// Lab-only static cache: no credentials, business DB, network API or dynamic caching.
const CACHE='factea-license-lab-c3-shell-v1',PATHS=['/','/verifier.js','/bootstrap.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(PATHS);await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||u.search||!PATHS.includes(u.pathname))return;
 e.respondWith((async()=>{const c=await caches.open(CACHE),r=await c.match(u.pathname);return r??new Response('Fixture missing',{status:503})})());
});
