import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {defaultCompany,newDocument} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
const engine=process.argv[2],out=process.env.PROOF,{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert(['chromium','webkit'].includes(engine));assert(out);fs.mkdirSync(out,{recursive:true});
const old=path.resolve('dist'),candidate=path.resolve(out,'candidate');
const releaseRehearsal=process.env.FACTEA_ARCHIVE_RELEASE_REHEARSAL==='1';
const pesLegacy=process.env.FACTEA_PES_LEGACY_WRITER==='1';
let root=old,unavailable=false,tamper=false,blocked=0,tampered=0;
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.gz':'application/gzip'};
const server=http.createServer((req,res)=>{
 if(unavailable){blocked++;return res.writeHead(503,{'Cache-Control':'no-store'}).end('Origin unavailable')}
 const u=new URL(req.url,'http://localhost'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});
 if(tamper&&u.pathname==='/index.html'){tampered++;return res.end(Buffer.concat([fs.readFileSync(f),Buffer.from('<!-- synthetic integrity failure -->')]))}
 res.end(fs.readFileSync(f))
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
if(releaseRehearsal)execFileSync(process.execPath,['scripts/build-archive-release.mjs','archive-release',candidate],{stdio:'inherit',env:{...process.env,VITE_FACTEA_ARCHIVE_ORIGIN:origin}});else {execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--mode','archive-release-candidate','--outDir',candidate,'--emptyOutDir'],{stdio:'inherit'});execFileSync(process.execPath,['scripts/build-sw.mjs',candidate],{stdio:'inherit'})}
const oldManifest=JSON.parse(fs.readFileSync(path.join(old,'precache.json'))),newManifest=JSON.parse(fs.readFileSync(path.join(candidate,'precache.json')));assert.notEqual(oldManifest.cache,newManifest.cache);
let browser;const checks=[],errors=[],db='facture-pwa-production-r9',pass='synthetic PWA migration';
const check=async(label,fn)=>{await fn();checks.push(label);console.log('U4C_PWA_CHECK PASS '+label)};
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true});
const ver=p=>p.evaluate(async n=>(await indexedDB.databases()).find(x=>x.name===n)?.version,db);
const snap=p=>p.evaluate(async n=>{const d=await new Promise((resolve,reject)=>{const r=indexedDB.open(n);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});try{return await new Promise((resolve,reject)=>{const tx=d.transaction(['documents','counters'],'readonly'),a=tx.objectStore('documents').getAll(),b=tx.objectStore('counters').getAll();tx.oncomplete=()=>resolve({documents:a.result,counters:b.result});tx.onabort=()=>reject(tx.error)})}finally{d.close()}},db);
const originalStores=p=>p.evaluate(async name=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{const names=Array.from(db.objectStoreNames);return await new Promise((ok,bad)=>{const tx=db.transaction(names,'readonly'),rows=Object.create(null);for(const n of names){const s=tx.objectStore(n),k=s.getAllKeys(),v=s.getAll();rows[n]={keys:[],values:[]};k.onsuccess=()=>rows[n].keys=k.result;v.onsuccess=()=>rows[n].values=v.result;}tx.oncomplete=()=>ok(rows);tx.onabort=()=>bad(tx.error);tx.onerror=()=>bad(tx.error);});}finally{db.close();}},db);
const verifyOriginalStores=async(p,before,label)=>{
 const after=await originalStores(p),names=Object.keys(before);
 assert.deepEqual(Object.keys(after).sort(),[...names,'pdfArchives'].sort(),label+': exact store set');
 assert.deepEqual(after.pdfArchives,{keys:[],values:[]},label+': empty migration archive');
 // DB13→14 and DB14→15 initialize these two registries only. Assert exact values and reject every other addition.
 const additions=[['document-versions-v1',{schema:1,native:[],continuations:[]}],['pdf-archive-index-v1',[]]];
 assert.ok(additions.every(([key])=>!before.settings.keys.includes(key)),'registries must be absent before consent');
 for(const name of names){
  let expected=before[name];
  if(name==='settings'){
   const rows=[...expected.keys.map((key,i)=>[key,expected.values[i]]),...additions].sort(([a],[b])=>a<b?-1:a>b?1:0);
   expected={keys:rows.map(x=>x[0]),values:rows.map(x=>x[1])};
  }
  assert.deepEqual(after[name],expected,label+': '+name);
 }
 return names;
};
async function awaitActivated(p,cache,count){
 const result=await p.evaluate(async({cache,count})=>{
  const sw=navigator.serviceWorker,reg=await sw.ready;
  return await new Promise((resolve,reject)=>{
   const watched=new Set();let settled=false,checking=false,again=false;
   const cleanup=()=>{clearTimeout(deadline);sw.removeEventListener('controllerchange',check);reg.removeEventListener('updatefound',check);for(const w of watched)w.removeEventListener('statechange',check)};
   const finish=(error,value)=>{if(settled)return;settled=true;cleanup();error?reject(error):resolve(value)};
   const watch=()=>{for(const w of [reg.installing,reg.waiting,reg.active,sw.controller])if(w&&!watched.has(w)){watched.add(w);w.addEventListener('statechange',check)}};
   async function check(){if(settled)return;watch();if(checking){again=true;return}checking=true;try{const c=sw.controller;const keys=await caches.keys();if(c&&c===sw.controller&&c===reg.active&&c.state==='activated'&&keys.includes(cache)){const store=await caches.open(cache);const index=await store.match('/index.html');const entries=(await store.keys()).length;if(index&&entries===count&&c===sw.controller&&c===reg.active&&c.state==='activated'){finish(null,{activated:true,controlled:true,keys,entries,cache});return}}}catch(e){finish(e);return}finally{checking=false;if(again&&!settled){again=false;void check()}}}
   const deadline=setTimeout(()=>finish(Error('Service worker activation deadline: '+JSON.stringify({controller:sw.controller?.state,active:reg.active?.state,installing:reg.installing?.state,waiting:reg.waiting?.state,controllerChanges:window.__controllerChanges}))),90000);
   sw.addEventListener('controllerchange',check);reg.addEventListener('updatefound',check);void check();
  });
 },{cache,count});
 assert.equal(result.activated,true);assert(result.keys.includes(cache));assert.equal(result.entries,count);console.log('U4C_PWA_ACTIVATED',result.cache,result.entries);return result;
}
const activated=(p,m)=>awaitActivated(p,m.cache,m.manifest.length);
const verified=async(p,m)=>{const rows=await p.evaluate(async n=>{const c=await caches.open(n),out=[];for(const r of await c.keys()){const b=await(await c.match(r)).arrayBuffer();out.push({url:new URL(r.url).pathname,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('')})}return out},m.cache);const missing=m.manifest.filter(f=>!rows.some(r=>r.url===f.url)).map(f=>f.url),changed=m.manifest.filter(f=>rows.some(r=>r.url===f.url&&r.sha256!==f.sha256)).map(f=>f.url);assert.equal(rows.length,m.manifest.length,JSON.stringify({cache:m.cache,missing,changed}));assert.deepEqual(missing,[]);assert.deepEqual(changed,[]);console.log('U4C_PWA_CACHE_VERIFIED',m.cache,rows.length)};
const update=async(p,expectFailure)=>p.evaluate(async failed=>{
 const sw=navigator.serviceWorker,reg=await sw.getRegistration(),previous=sw.controller;
 return new Promise((resolve,reject)=>{
  let worker,done=false;
  const finish=(err,val)=>{if(done)return;done=true;clearTimeout(deadline);reg.removeEventListener('updatefound',found);sw.removeEventListener('controllerchange',check);worker?.removeEventListener('statechange',check);err?reject(err):resolve(val)};
  const check=()=>{if(!worker)return;if(failed&&worker.state==='redundant')finish(null,{state:worker.state,same:sw.controller===previous});else if(!failed&&worker.state==='activated'&&sw.controller===worker)finish(null,{state:worker.state,same:sw.controller===previous});else if(!failed&&worker.state==='redundant')finish(Error('Unexpected redundant worker'))};
  const found=()=>{worker=reg.installing;if(worker){worker.addEventListener('statechange',check);check()}};
  const deadline=setTimeout(()=>finish(Error('Worker update deadline '+JSON.stringify({worker:worker?.state,active:reg.active?.state,controller:sw.controller?.state}))),90000);
  reg.addEventListener('updatefound',found);sw.addEventListener('controllerchange',check);reg.update().catch(e=>finish(e));
 });
},expectFailure);
const previousAfterActivation={...oldManifest,manifest:oldManifest.manifest.filter(x=>!x.url.startsWith('/ocr/')&&x.url!=='/vendor/tesseract.esm.min.js')};
const observedUpdate=async p=>p.evaluate(async ({name,count})=>{
 const sw=navigator.serviceWorker,reg=await sw.getRegistration(),previous=sw.controller;
 if(!reg||!previous)throw Error('No previous controller');
 const timeline=[],seen=new Set();
 const add=(event)=>{if(timeline.length<40)timeline.push({event,controller:sw.controller?.state??null,active:reg.active?.state??null,installing:reg.installing?.state??null,same:sw.controller===previous});};
 const watch=()=>{for(const w of [reg.installing,reg.waiting,reg.active,sw.controller])if(w&&!seen.has(w)){seen.add(w);w.addEventListener('statechange',()=>add('worker:'+w.state));}};
 sw.addEventListener('controllerchange',()=>{add('controllerchange');watch();});
 reg.addEventListener('updatefound',()=>{add('updatefound');watch();});watch();add('before-update');
 let failure=null,keys=[];
 reg.update().then(()=>{add('update-resolved');watch();},e=>{failure=String(e);add('update-error');});
 const limit=performance.now()+90000;
 while(performance.now()<limit&&!failure){
  watch();keys=await caches.keys();const w=sw.controller;
  if(w&&w!==previous&&w===reg.active&&w.state==='activated'&&keys.includes(name)){
   const size=(await (await caches.open(name)).keys()).length;
   if(size===count&&w===sw.controller&&w===reg.active&&w.state==='activated'){add('verified');return {state:'activated',same:false,timeline,keys};}
  }
  await new Promise(ok=>setTimeout(ok,100));
 }
 throw Error('Worker update not verified '+JSON.stringify({failure,timeline,keys}));
},{name:newManifest.cache,count:newManifest.manifest.length});
try{
 browser=await(engine==='webkit'?webkit:chromium).launch();const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true}),p=await ctx.newPage(),stale=await ctx.newPage();
 for(const q of [p,stale])q.on('pageerror',e=>errors.push(e.message));
 const now=new Date(),year=now.getFullYear(),company={...defaultCompany(year),name:'FACTEA DEMO',address:'Rabat',onboardingCompleted:true};
 const d={...newDocument('FACTURE',20,'',now),id:'pwa-invoice',number:'F-'+year+'-001',status:'FINALIZED',finalizedAt:now.toISOString(),client:'CLIENT PWA DEMO',object:'Synthetic',issuerSnapshot:captureIssuer(company),lines:[{id:'pwa-line',designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]};
 const fixture={version:3,company,documents:[d],clients:[],catalog:[],counters:[{key:'FACTURE:'+year,last:1}],exportedAt:now.toISOString()};let before,fullBefore,checkedStores;
 await check('old PWA controls navigation with exact cache hashes and DB13',async()=>{await p.goto(origin);await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await p.getByRole('checkbox').check();await btn(p,'Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();await activated(p,oldManifest);await verified(p,oldManifest);assert.equal(await ver(p),13);before=await snap(p);if(pesLegacy)fullBefore=await originalStores(p);await stale.goto(origin);await stale.getByRole('heading',{name:'Tableau de bord'}).waitFor();await btn(stale,'＋ Créer un document').click();await stale.getByRole('dialog',{name:'Nouveau document'}).getByRole('button',{name:'Devis',exact:true}).click();await stale.getByLabel('Client',{exact:true}).fill('STALE SYNTHETIC');assert(await btn(stale,'Enregistrer').isEnabled())});
 await check('corrupted update fails integrity and old cache remains usable',async()=>{root=candidate;tamper=true;const result=await update(p,true);assert.equal(result.state,'redundant');assert.equal(result.same,true);assert(tampered>0);assert(!(await p.evaluate(()=>caches.keys())).includes(newManifest.cache));await verified(p,oldManifest);assert.equal(await ver(p),13);assert.deepEqual(await snap(p),before);tamper=false});
 await check('verified update activates; previous immutable cache retained; DB13 still locked on reload',async()=>{const result=await (pesLegacy?observedUpdate(p):update(p,false));assert.equal(result.state,'activated');assert.equal(result.same,false);if(pesLegacy)console.log('PES_HISTORICAL_UPDATE '+JSON.stringify(result));await activated(p,newManifest);await verified(p,newManifest);await verified(p,pesLegacy?previousAfterActivation:oldManifest);await p.reload();await p.getByRole('heading',{name:'Sécuriser votre historique'}).waitFor();await p.getByText(/DB13 → DB15/).waitFor();assert(await btn(p,'Vérifier et migrer').isDisabled());assert.deepEqual(await snap(p),before);assert.equal(await ver(p),13)});
 const readyHeading=pesLegacy?'Mon espace de travail':'Tableau de bord';
 await check('offline cached candidate can authenticate saved file and migrate without network',async()=>{unavailable=true;const probe=await p.evaluate(async()=> (await fetch('/__offline_probe__?uncached=1',{cache:'no-store'})).status);assert.equal(probe,503);assert(blocked>=1);if(engine==='chromium')await ctx.setOffline(true);await p.reload();await p.getByText(/DB13 → DB15/).waitFor();await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const dl=p.waitForEvent('download');await btn(p,'Exporter la copie chiffrée').click();const copy=path.join(out,'pwa-source.factea');await(await dl).saveAs(copy);await p.getByLabel('Sélectionner la copie enregistrée').setInputFiles(copy);await p.getByLabel('Phrase secrète de la copie').fill(pass);await p.getByRole('checkbox').check();await btn(p,'Vérifier et migrer').click();
 const checkpoint=async()=>{if(!pesLegacy)return;const version=await ver(p);const state=await p.evaluate(()=>({headings:[...document.querySelectorAll('h1,h2')].map(x=>x.textContent?.trim()),alerts:[...document.querySelectorAll('[role="alert"],[role="status"]')].map(x=>x.textContent?.trim()).filter(Boolean),controller:navigator.serviceWorker.controller?.state??null}));fs.writeFileSync(path.join(out,'migration-state.json'),JSON.stringify({version,state,blocked,errors},null,2));await p.screenshot({path:path.join(out,'migration.png'),animations:'disabled',timeout:5000});};
 try{await p.getByRole('heading',{name:readyHeading,exact:true}).waitFor();}catch(e){await checkpoint().catch(x=>console.error('Diagnostic capture failed:',String(x)));throw e;}
 await checkpoint().catch(x=>console.error('Diagnostic capture failed:',String(x)));assert.equal(await ver(p),15);assert.deepEqual(await snap(p),before);await p.reload();await p.getByRole('heading',{name:readyHeading,exact:true}).waitFor();assert.equal(await ver(p),15)});
 await check('stale old UI cannot save after schema migration; original and counters unchanged',async()=>{await btn(stale,'Enregistrer').click();await stale.getByRole('status').filter({hasText:/version/i}).waitFor();assert.equal(await stale.getByText('Brouillon enregistré',{exact:true}).count(),0);assert.equal(await ver(p),15);assert.deepEqual(await snap(p),before);await stale.reload();await stale.getByRole('heading',{name:readyHeading,exact:true}).waitFor();assert.equal(await ver(stale),15)});
 if(pesLegacy){
  await check('actual legacy writer remains fenced and migrated data reopens after reconnect',async()=>{
   unavailable=false;await ctx.setOffline(false);
   const probe=await fetch(origin+'/precache.json',{cache:'no-store'});
   assert.equal(probe.status,200);assert.equal((await probe.json()).cache,newManifest.cache);
   await p.reload();await p.getByRole('heading',{name:readyHeading,exact:true}).waitFor();
   assert.equal(await ver(p),15);assert.deepEqual(await snap(p),before);
   checkedStores=await verifyOriginalStores(p,fullBefore,'reconnected data');
   await p.screenshot({path:path.join(out,'legacy-reconnected.png'),animations:'disabled'});
  });
 }
 assert.deepEqual(errors,[]);assert.equal(checks.length,pesLegacy?6:5);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({engine,checks,checkedStores,oldCache:oldManifest.cache,newCache:newManifest.cache,oldAssets:oldManifest.manifest.length,newAssets:newManifest.manifest.length,blocked,tampered,scope:'Actual generated service worker, synthetic local origin, server 503 on both engines and browser offline Chromium. No device or real release activation.'},null,2));console.log(releaseRehearsal?'U4C_RELEASE_PWA_PASS':'U4C_PWA_PASS',engine,checks.length,oldManifest.manifest.length,newManifest.manifest.length)
}finally{await browser?.close();server.close();fs.rmSync(candidate,{recursive:true,force:true})}
