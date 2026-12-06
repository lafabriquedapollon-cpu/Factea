import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE);
const pw=require('playwright'),name=process.argv[2];
const js=readFileSync(process.argv[3]),html=Buffer.from('<!doctype html><meta charset="utf-8"><script src="/bundle.js"></script>'),sw=Buffer.from("self.addEventListener('install',e=>e.waitUntil(caches.open('sc-v1').then(c=>c.addAll(['/','/bundle.js'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||new Response('not cached',{status:503}))));");
let down=false;
const server=createServer((req,res)=>{if(down){res.writeHead(503);res.end();return;}const body=req.url==='/'?html:req.url==='/bundle.js'?js:req.url==='/sw.js'?sw:null;if(!body){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',req.url==='/'?'text/html':'application/javascript');res.setHeader('Cache-Control','no-store');res.end(body);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await pw[name].launch({headless:true});const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url());});
 await page.goto(origin);await page.waitForFunction(()=>typeof globalThis.scRun==='function');
 const online=await page.evaluate(()=>globalThis.scRun());assert.equal(online.intent,30);assert.equal(online.scenarios,3);assert.equal(online.priceChecks,2);assert.equal(online.explanations,1);assert.equal(online.challenge.conservative,20);assert.equal(online.challenge.correctFields,28);assert.equal(online.challenge.unsafeActions,0);
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;});await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const manifest=Object.fromEntries([['/',html],['/bundle.js',js]].map(([p,b])=>[p,createHash('sha256').update(b).digest('hex')]));
 const cached=await page.evaluate(async manifest=>{const c=await caches.open('sc-v1'),keys=await c.keys();if(keys.length!==Object.keys(manifest).length)throw Error('cache count');for(const [path,expected] of Object.entries(manifest)){const r=await c.match(path);if(!r)throw Error('cache missing '+path);const digest=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());const actual=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');if(actual!==expected)throw Error('cache hash '+path);}return keys.length;},manifest);
 assert.equal(cached,2);
 down=true;assert.equal((await fetch(origin+'/')).status,503);assert.equal((await fetch(origin+'/bundle.js')).status,503);
 // Match the already qualified L03 method: Playwright's offline emulation on Chromium,
 // origin unavailable (HTTP 503) on WebKit. The worker must serve verified cached assets.
 if(name==='chromium')await ctx.setOffline(true);
 await page.reload({waitUntil:'load'});await page.waitForFunction(()=>typeof globalThis.scRun==='function');
 const offline=await page.evaluate(()=>globalThis.scRun());assert.deepEqual(offline,online);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('SC_L08_BROWSER_PASS',name,'30 initial intent cases + 20 challenge intents + 28 field challenges, 3 scenarios, 2 price checks, 1 explanation online and cached reload; identical replay wire; zero external requests/page errors; cachedAssets='+cached+'; network='+(name==='chromium'?'browser offline + origin 503':'origin 503 simulation'));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
