// Local-only PWA proof; no live data, no deployment.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createRequire} from 'node:module';
import {buildScPwa} from './pwa-build.mjs';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4189';
assert.ok(['chromium','webkit'].includes(engine));
const own=!process.argv[3],root=resolve(process.argv[3]??await buildScPwa());
assert.ok(root.includes('factea-sc-pwa-qualification-'));
const conf=JSON.parse(await readFile('vercel.json','utf8')),headers=Object.fromEntries(conf.headers[0].headers.map(h=>[h.key,h.value])),manifest=JSON.parse(await readFile(resolve(root,'precache.json'),'utf8'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
let unavailable=false;
const server=createServer(async(req,res)=>{
 try{
  if(unavailable){res.writeHead(503,{'Cache-Control':'no-store'});res.end('OFFLINE');return;}
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
  const url=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!p.startsWith(root+sep)||!(await stat(p)).isFile()){res.writeHead(404);res.end();return;}
  const bytes=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end();}
});
let browser,wrongServer;
const out='sc-l10-ui/'+engine;await mkdir(out,{recursive:true});
try{
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(4189,'127.0.0.1',ok)});
 for(const f of manifest.manifest){const r=await fetch(origin+f.url);assert.equal(r.status,200);assert.equal(r.headers.get('content-encoding'),null);assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())).toString('hex'),f.sha256,'HTTP bytes '+f.url);}
 browser=await pw[engine].launch();
 // The same compiled bytes on a different secure loopback port must fail before any database or worker access.
 wrongServer=createServer(server.listeners('request')[0]);
 await new Promise((ok,bad)=>{wrongServer.once('error',bad);wrongServer.listen(4187,'127.0.0.1',ok)});
 const wrongContext=await browser.newContext(),wrongPage=await wrongContext.newPage(),wrongErrors=[];
 wrongPage.on('pageerror',e=>wrongErrors.push(String(e)));
 await wrongPage.goto('http://127.0.0.1:4187/',{waitUntil:'load'});
 const wrong=await wrongPage.evaluate(async()=>{
  const inspect=async(fn)=>{try{return {count:(await fn()).length,error:null}}catch(e){return {count:null,error:e.name}}};
  return {origin:location.origin,secure:isSecureContext,api:!!window.__scPwaQualification,databases:await inspect(()=>indexedDB.databases()),workers:await inspect(()=>navigator.serviceWorker.getRegistrations())};
 });
 assert.equal(wrong.origin,'http://127.0.0.1:4187');assert.equal(wrong.api,false);
 for(const check of [wrong.databases,wrong.workers])assert.ok(check.count===0&&check.error===null||check.count===null&&check.error==='SecurityError',JSON.stringify(wrong));
 assert.ok(wrongErrors.some(e=>e.includes('Artefact SC compilé et origine isolée requis')),JSON.stringify({wrong,wrongErrors}));
 await wrongContext.close();await new Promise(ok=>wrongServer.close(ok));wrongServer=undefined;
 const context=await browser.newContext({viewport:{width:390,height:844}}),external=[],errors=[];
 context.on('request',r=>{if(!r.url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.method()))external.push(r.url());});
 const newPage=async()=>{const p=await context.newPage();p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')console.log('PWA_CONSOLE',m.text().slice(0,400))});return p;};
 let page=await newPage(),started=Date.now();
 await page.goto(origin+'/',{waitUntil:'load'});await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 const cacheProof=await page.evaluate(async({cache,manifest})=>{const c=await caches.open(cache),keys=await c.keys();for(const f of manifest){const r=await c.match(f.url);if(!r)throw Error('Missing '+f.url);const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');if(h!==f.sha256)throw Error('Hash '+f.url);}return {verified:manifest.length,keys:keys.length};},manifest);
 assert.equal(cacheProof.verified,manifest.manifest.length);
 const installMs=Date.now()-started;
 const scope=await page.evaluate(()=>window.__scPwaQualification.scopeProof());assert.deepEqual(scope,{refused:true,dbCreated:false});
 await page.getByRole('button',{name:'Initialiser le jeu synthétique',exact:true}).click();
 await page.getByRole('heading',{name:'Choisir un modèle',exact:true}).waitFor({timeout:30000});
 const snapshot=()=>page.evaluate(()=>window.__scPwaQualification.snapshot());
 const click=name=>page.getByRole('button',{name,exact:true}).click(),status=()=>page.locator('[data-sc-store-status]'),price=()=>page.getByLabel('Prix central HT / kg',{exact:true});
 const initial=await snapshot();assert.equal(initial.archives,1);assert.equal(initial.simulations.simulations.length,0);
 await click('Ouvrir l’exemple Import et distribution');await click('Créer un brouillon local');
 await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();await price().fill('240');
 await page.waitForFunction(async()=>{const x=await window.__scPwaQualification.snapshot();return x.simulations.simulations[0]?.draft.price==='240';});
 await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();
 await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');
 assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');await click('Enregistrer et valider');await status().filter({hasText:'Simulation validée et sauvegardée'}).waitFor();
 const validated=await snapshot(),row=validated.simulations.simulations[0],id=row.id,label='Reprendre '+row.draft.title+' · '+id;
 assert.equal(row.versions.length,1);assert.equal(validated.archive,initial.archive);
 await page.screenshot({path:out+'/sc-pwa-online.png',fullPage:true,animations:'disabled'});
 await page.close();unavailable=true;assert.equal((await fetch(origin+'/')).status,503);assert.equal((await fetch(origin+'/sw.js')).status,503);
 if(engine==='chromium')await context.setOffline(true);
 const coldStart=Date.now();page=await newPage();await page.goto(origin+'/',{waitUntil:'load',timeout:20000});
 await page.getByRole('button',{name:label,exact:true}).waitFor({timeout:15000});const coldTabMs=Date.now()-coldStart;
 assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);if(engine==='chromium')assert.equal(await page.evaluate(()=>navigator.onLine),false);
 const cold=await snapshot();assert.deepEqual(cold,validated);
 await click(label);assert.equal(await price().inputValue(),'240');await price().fill('241');
 await page.waitForFunction(async()=>{const x=await window.__scPwaQualification.snapshot();return x.simulations.simulations[0]?.draft.price==='241';});await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();
 await click('Fermer le brouillon');await page.getByRole('button',{name:label,exact:true}).waitFor();await page.close();
 page=await newPage();await page.goto(origin+'/',{waitUntil:'load',timeout:20000});await click(label);assert.equal(await price().inputValue(),'241');
 const changed=await snapshot();assert.equal(changed.simulations.simulations[0].versions[0].wire,row.versions[0].wire);assert.equal(changed.archive,validated.archive);
 await page.screenshot({path:out+'/sc-pwa-offline.png',fullPage:true,animations:'disabled'});

 // Additional two-model and real two-tab UI acceptance in the same isolated DB.
 const importSaved=changed.simulations.simulations.find(x=>x.id===id);
 assert.equal(importSaved.draft.price,'241');
 await click('Fermer le brouillon');
 await click('Ouvrir l’exemple Appels d’offres BPU/DQE');await click('Créer un brouillon local');
 await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();
 const tenderPrice=()=>page.getByLabel('Prix central HT ligne A',{exact:true});
 await tenderPrice().fill('100');
 await page.waitForFunction(async()=>{const x=await window.__scPwaQualification.snapshot();return x.simulations.simulations.some(s=>s.draft.kind==='TENDER'&&s.draft.price==='100');});
 await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();
 await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');
 assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'450,00 MAD');
 await click('Enregistrer et valider');await status().filter({hasText:'Simulation validée et sauvegardée'}).waitFor();
 const two=await snapshot(),tender=two.simulations.simulations.find(x=>x.draft.kind==='TENDER');
 assert.equal(two.simulations.simulations.length,2);assert.equal(tender.versions.length,1);
 assert.deepEqual(two.simulations.simulations.find(x=>x.id===id),importSaved);assert.equal(two.archive,initial.archive);
 await page.screenshot({path:out+'/sc-pwa-two-models.png',fullPage:true,animations:'disabled'});
 const tenderLabel='Reprendre '+tender.draft.title+' · '+tender.id;
 await click('Fermer le brouillon');await page.close();
 page=await newPage();await page.goto(origin+'/',{waitUntil:'load',timeout:20000});
 await page.getByRole('button',{name:label,exact:true}).waitFor();
 await page.getByRole('button',{name:tenderLabel,exact:true}).waitFor();
 assert.deepEqual(await snapshot(),two);
 await click(tenderLabel);assert.equal(await tenderPrice().inputValue(),'100');
 const second=await newPage();await second.goto(origin+'/',{waitUntil:'load',timeout:20000});
 await second.getByRole('button',{name:tenderLabel,exact:true}).click();
 const secondPrice=second.getByLabel('Prix central HT ligne A',{exact:true});
 assert.equal(await secondPrice.inputValue(),'100');
 await tenderPrice().fill('101');
 await page.waitForFunction(async tid=>{const s=await window.__scPwaQualification.snapshot();return s.simulations.simulations.find(x=>x.id===tid)?.draft.price==='101';},tender.id);
 await status().filter({hasText:'Brouillon sauvegardé'}).waitFor();
 const winner=await snapshot();
 await secondPrice.fill('102');
 await second.locator('[data-sc-store-status]').filter({hasText:'Conflit : saisie locale conservée'}).waitFor();
 assert.equal(await secondPrice.inputValue(),'102');assert.deepEqual(await snapshot(),winner);
 await second.screenshot({path:out+'/sc-pwa-two-tab-conflict.png',fullPage:true,animations:'disabled'});
 await second.getByRole('button',{name:'Conserver une copie locale',exact:true}).click();
 await second.locator('[data-sc-store-status]').filter({hasText:'Brouillon sauvegardé'}).waitFor();
 const copied=await snapshot(),original=copied.simulations.simulations.find(x=>x.id===tender.id),copy=copied.simulations.simulations.find(x=>x.id!==id&&x.id!==tender.id);
 assert.equal(copied.simulations.simulations.length,3);
 assert.deepEqual(original,winner.simulations.simulations.find(x=>x.id===tender.id));
 assert.equal(original.draft.price,'101');assert.equal(original.versions[0].wire,tender.versions[0].wire);
 assert.equal(copy.draft.price,'102');assert.equal(copy.versions.length,0);assert.ok(copy.draft.title.endsWith(' — copie de conflit'));
 assert.deepEqual(copied.simulations.simulations.find(x=>x.id===id),importSaved);assert.equal(copied.archive,initial.archive);
 await second.close();await page.close();
 page=await newPage();await page.goto(origin+'/',{waitUntil:'load',timeout:20000});
 await page.getByRole('button',{name:tenderLabel,exact:true}).waitFor();
 await page.getByRole('button',{name:'Reprendre '+copy.draft.title+' · '+copy.id,exact:true}).waitFor();
 assert.deepEqual(await snapshot(),copied);
 console.log('SC_L11C_MULTI_MODEL_CONFLICT_PASS',JSON.stringify({engine,profitMinor:'45000',models:2,originalPrice:'101',conflictCopyPrice:'102',simulations:3,historyUnchanged:true,archiveUnchanged:true,coldReload:true,realTwoTabs:true,physical:false,originUnavailable:unavailable}));

 const backup=await page.evaluate(()=>window.__scPwaQualification.backupProof());
 assert.ok(backup.wrong&&backup.tamper&&backup.equal&&backup.predecessorRefused&&backup.unchanged);assert.equal(backup.archives,1);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 const report={engine,installMs,coldTabMs,cacheProof,scope,wrongOriginRefused:true,wrongOriginInspection:wrong,validatedPrice:'240',reopenedPrice:'241',profitMinor:'48000',historicalWireUnchanged:true,archiveUnchanged:true,backup,originUnavailable:true,networkEmulation:engine==='chromium',physical:false,cache:manifest.cache};
 await writeFile(out+'/sc-pwa-multi-model-proof.json',JSON.stringify(report,null,2));console.log('SC_L11C_MULTI_MODEL_BACKUP_PASS',JSON.stringify(report));
}finally{if(browser)await browser.close();if(wrongServer?.listening)await new Promise(ok=>wrongServer.close(ok));if(server.listening)await new Promise(ok=>server.close(ok));if(own)await rm(root,{recursive:true,force:true});}
