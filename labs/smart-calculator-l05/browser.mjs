import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
const require=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE);
const pw=require('playwright'),name=process.argv[2];
const js=readFileSync(process.argv[3]),html=Buffer.from('<!doctype html><meta charset="utf-8"><script src="/bundle.js"></script>'),sw=Buffer.from("self.addEventListener('install',e=>e.waitUntil(caches.open('sc-v1').then(c=>c.addAll(['/','/bundle.js'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||new Response('not cached',{status:503}))));");
let down=false;
const server=createServer((req,res)=>{if(down){res.writeHead(503);res.end();return;}const body=req.url==='/'?html:req.url==='/bundle.js'?js:req.url==='/sw.js'?sw:null;if(!body){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',req.url==='/'?'text/html':'application/javascript');res.end(body);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await pw[name].launch({headless:true});const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url());});
 await page.goto(origin);await page.waitForFunction(()=>typeof globalThis.scRun==='function');
 const online=await page.evaluate(()=>globalThis.scRun());assert.equal(online.oracle,240);assert.equal(online.total,'160');assert.equal(online.stages,2);
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;});await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 down=true;await ctx.setOffline(true);await page.reload();await page.waitForFunction(()=>typeof globalThis.scRun==='function');
 const offline=await page.evaluate(()=>globalThis.scRun());assert.deepEqual(offline,online);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('SC_L05_BROWSER_PASS',name,'240/240 online and offline; zero external requests/page errors; same snapshot');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
