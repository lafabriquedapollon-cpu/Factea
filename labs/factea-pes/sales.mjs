import {creditFixture} from './credit-fixture.mjs';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createServer as createViteServer} from 'vite';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join,sep,extname} from 'node:path';
import {createServer} from 'node:http';
import {decryptSimulationBackup,encryptOsBackup} from '../../src/data/encryptedBackup.ts';
import {searchFixture} from './search-fixture.mjs';
import {pdfVolumeFixture} from './pdf-volume-fixture.mjs';
import {stockValuationReport} from '../../src/domain/stockValuationReport.ts';
import {applyBusinessCommand} from '../../src/domain/businessProfile.ts';
import {parseBusinessState} from '../../src/data/businessState.ts';
import {proposeStockValue,receiptTotals} from '../../src/domain/stockValueCommands.ts';
import {proposeDelivery} from '../../src/domain/stockDelivery.ts';
import {readContractRegistry} from '../../src/domain/contracts.ts';
import {prepareContractDraft} from '../../src/domain/contractDraft.ts';
import {occurrenceKey} from '../../src/domain/contractSchedule.ts';
import {restorationFixture} from './restore-fixture.mjs';
import {parseDocumentVersionBackup} from '../../src/data/documentVersionBackup.ts';
import {parseArchiveBackup,archiveBackupWire,archiveId} from '../../src/data/archiveBackup.ts';
import {parseOsBackup} from '../../src/data/osBackup.ts';
import {norm} from '../../src/data/memory.ts';
import {emptyReminderRegistry} from '../../src/domain/osReminderRegistry.ts';
const fixtureId='pes-vente-v2-from-workflow-48645072870',phrase='synthetic-production-release';
const engine=process.argv[2]; assert.ok(['chromium','webkit'].includes(engine));
const out=resolve(process.env.PES_EVIDENCE??'pes-evidence',engine);
const dir=await mkdtemp(join(tmpdir(),'factea-pes-')),root=join(dir,'factea-os17-app-pes');
const server=createServer();let servedRoot=root,workerHttpTrace=null,originUnavailable=false,deniedRequests=0,rootNavigations=0;const pw=createRequire(resolve(process.env.SC_PLAYWRIGHT_PACKAGE))('playwright');
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const evidence={head,engine,scope:'QA-isolated browser acceptance, not deployed',fixtureId,viewport:{width:390,height:844},runs:[]};
const extensions={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.wasm':'application/wasm','.png':'image/png','.woff2':'font/woff2'};
const moneyFmt=n=>n.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).replace(/[\u00a0\u202f]/g,' ');
const clean=v=>v.replace(/[\u00a0\u202f]/g,' ');
await mkdir(out,{recursive:true});
let browser,transactionLab;
try{
 const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
 const input=await readFile(process.env.PES_V15); evidence.fixtureSourceSha256=sha(input);
 const core=await decryptSimulationBackup(input,phrase);
 const fixture=await encryptOsBackup({version:16,core,reminders:emptyReminderRegistry()},phrase); evidence.fixtureSha256=sha(fixture);
 // Keep other scenarios on exactly the original fixture. Build the restore variant only in its own test.
 let restoreWire,restoreBytes,searchData,searchBytes,stockBytes,clientBytes,volumeData,volumeBytes;
 let staleQuoteBytes;
 const prepareStaleQuote=async()=>{if(!staleQuoteBytes){
  const {base,archives}=await parseArchiveBackup(core.archive),stamp='2026-12-17T00:00:00.000Z';
  const client={id:'pes-qa-stale-client',name:'Client fictif transfert PES',company:'',address:'',ice:'',ifNumber:'',phone:'',email:'',usageCount:0,createdAt:stamp,updatedAt:stamp};
  assert.ok(!base.base.clients.some(c=>c.id===client.id||c.name===client.name));
  base.base.clients.push(client);base.base.clients.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const wire=await parseOsBackup({version:16,core:{...core,archive:await archiveBackupWire(base,archives)},reminders:emptyReminderRegistry()});
  staleQuoteBytes=await encryptOsBackup(wire,phrase);evidence.staleQuoteFixtureSha256=sha(staleQuoteBytes);
 }return staleQuoteBytes;};

 const clientTarget={id:'pes-r20-client-reuse',name:'Client récurrent fictif PES R20',company:'Société fictive PES R20',address:'12 rue fictive, Rabat',ice:'000000000000123',ifNumber:'00000123',phone:'',email:'',usageCount:0,createdAt:'2026-12-14T12:00:00.000Z',updatedAt:'2026-12-14T12:00:00.000Z'};
 const prepareClient=async()=>{if(!clientBytes){const {base,archives}=await parseArchiveBackup(core.archive);assert.ok(base.base.clients.every(c=>c.id!==clientTarget.id&&c.ice!==clientTarget.ice&&norm(c.company||c.name)!==norm(clientTarget.company)));base.base.clients.push(clientTarget);const wire=await parseOsBackup({version:16,core:{...core,archive:await archiveBackupWire(base,archives)},reminders:emptyReminderRegistry()});assert.deepEqual(parseDocumentVersionBackup(wire.core.archive.base).base.clients.find(c=>c.id===clientTarget.id),clientTarget);clientBytes=await encryptOsBackup(wire,phrase);evidence.clientFixtureSha256=sha(clientBytes);}return clientBytes;};
 let articleBytes,articleExpected;
 const articleTarget={id:'pes-r22-article-target',designation:'PES R22 article 0999 CIBLE',unit:'Carton',lastUnitPriceHT:147.25,vatRate:20,usageCount:0,createdAt:'2026-12-14T12:00:00.000Z',updatedAt:'2026-12-14T12:00:00.000Z'};
 const prepareArticles=async()=>{if(!articleBytes){const {base,archives}=await parseArchiveBackup(core.archive);const catalog=base.base.catalog;assert.ok(catalog.length<=998);assert.ok(catalog.every(c=>!c.id.startsWith('pes-r22-article-')&&!norm(c.designation).includes('pes r22 article')));
  catalog.push(articleTarget,{...articleTarget,id:'pes-r22-article-neighbor',designation:'PES R22 article 0999 VOISIN',lastUnitPriceHT:149.75});
  for(let i=0;catalog.length<1000;i++)catalog.push({...articleTarget,id:'pes-r22-article-'+i,designation:'PES R22 article '+String(i).padStart(4,'0')+' AUTRE',lastUnitPriceHT:99.5});
  // The staged DB is read in IndexedDB primary-key order. Preserve the strict archive equality guard.
  const originalById=new Map(catalog.map(c=>[c.id,c]));assert.equal(originalById.size,1000);
  catalog.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  assert.ok(catalog.every((c,i)=>i===0||catalog[i-1].id<c.id));for(const c of catalog)assert.deepEqual(c,originalById.get(c.id));
  const wire=await parseOsBackup({version:16,core:{...core,archive:await archiveBackupWire(base,archives)},reminders:emptyReminderRegistry()});const stored=parseDocumentVersionBackup(wire.core.archive.base).base.catalog;assert.equal(stored.length,1000);assert.deepEqual(stored,catalog);assert.deepEqual(stored.find(x=>x.id===articleTarget.id),articleTarget);articleExpected=structuredClone(stored);articleBytes=await encryptOsBackup(wire,phrase);evidence.articleFixtureSha256=sha(articleBytes);}return articleBytes;};
 const creditCases=['PES-01.05','PES-01.06'],creditData={},creditBytes={};
 const prepareCredit=async id=>{if(!creditBytes[id]){
  creditData[id]=await creditFixture(core,emptyReminderRegistry(),id==='PES-01.06');
  creditBytes[id]=await encryptOsBackup(creditData[id].wire,phrase);
  (evidence.creditFixtures??={})[id]=sha(creditBytes[id]);
 }return creditBytes[id];};
 const stockCases=['PES-02.02','PES-02.03','PES-02.04'];
 const prepareStock=async()=>{if(!stockBytes){const wire=await restorationFixture(core,emptyReminderRegistry(),true);stockBytes=await encryptOsBackup(wire,phrase);evidence.stockFixtureSha256=sha(stockBytes);}return stockBytes;};
 let importBytes;
 const importA='pes-r68-import-a',importB='pes-r68-import-b';
 const prepareImport=async()=>{if(!importBytes){
  const prior=await restorationFixture(core,emptyReminderRegistry(),true);
  const {base,archives}=await parseArchiveBackup(prior.core.archive),b=base.base,state=b.business;
  assert.ok(state?.valuation);
  const day='2026-12-14',stamp=day+'T12:00:00.000Z';
  for(const [id,designation] of [[importA,'PES import article A'],[importB,'PES import article B']]){
   assert.ok(!b.catalog.some(c=>c.id===id||c.designation===designation));
   b.catalog.push({id,designation,unit:'Pièce',lastUnitPriceHT:0,vatRate:20,usageCount:0,createdAt:stamp,updatedAt:stamp});
  }
  b.catalog.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  let profile=state.profile;
  for(const articleId of [importA,importB])profile=applyBusinessCommand(profile,profile.revision,{kind:'CLASSIFY',articleId,itemType:'PRODUCT_TRACKED'},state.stock,b.catalog);
  // Headroom of exactly 50 units forces the second line to fail at 51, after line A is planned.
  const id='pes-r68-import-b-opening',stock=state.stock,register=state.valuation.register;
  const opening=proposeStockValue(profile,stock,register,{profileRevision:profile.revision,stockRevision:stock.revision,valueRevision:register.revision},{
   kind:'MOVE',movement:{kind:'OPENING',id,articleId:importB,date:day,quantityMilli:999_999_950_000,reason:'Limite synthétique PES'},
   cost:{kind:'KNOWN',goods:{id:id+':zero',reference:'Fixture PES R68',amountCents:0,certainty:'CONFIRMED'},direct:[],reason:'Valeur de fixture nulle'},
  },b.catalog,day);
  b.business=parseBusinessState({...state,profile,stock:opening.stock,valuation:{...state.valuation,register:opening.register}},b.catalog);
  const wire=await parseOsBackup({...prior,core:{...prior.core,archive:await archiveBackupWire(base,archives)}});
  importBytes=await encryptOsBackup(wire,phrase);evidence.importFixtureSha256=sha(importBytes);
 }return importBytes;};
 let stockRefusalBytes;
 const refusalService={id:'pes-r28-service',designation:'PES R28 service fictif non suivi',unit:'Heure',lastUnitPriceHT:150,vatRate:20,usageCount:0,createdAt:'2026-12-14T12:00:00.000Z',updatedAt:'2026-12-14T12:00:00.000Z'};
 const prepareStockRefusal=async()=>{if(!stockRefusalBytes){
  const stockWire=await restorationFixture(core,emptyReminderRegistry(),true),{base,archives}=await parseArchiveBackup(stockWire.core.archive),b=base.base,s=b.business;
  assert.ok(s?.valuation);assert.ok(b.catalog.every(x=>x.id!==refusalService.id&&norm(x.designation)!==norm(refusalService.designation)));
  b.catalog.push(refusalService);b.catalog.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const profile=applyBusinessCommand(s.profile,s.profile.revision,{kind:'CLASSIFY',articleId:refusalService.id,itemType:'SERVICE'},s.stock,b.catalog);
  b.business=parseBusinessState({...s,profile},b.catalog);
  const wire=await parseOsBackup({...stockWire,core:{...stockWire.core,archive:await archiveBackupWire(base,archives)}});
  stockRefusalBytes=await encryptOsBackup(wire,phrase);evidence.stockRefusalFixtureSha256=sha(stockRefusalBytes);
 }return stockRefusalBytes;};
 const prepareVolume=async()=>{if(!volumeData){volumeData=await searchFixture(core,emptyReminderRegistry(),10000);const parsed=parseDocumentVersionBackup(volumeData.wire.core.archive.base).base;assert.deepEqual([parsed.documents.length,parsed.clients.length,parsed.catalog.length],[10000,5000,5000]);volumeBytes=await encryptOsBackup(volumeData.wire,phrase);evidence.volumeSearchFixtureSha256=sha(volumeBytes);}return volumeBytes;};
 const prepareSearch=async()=>{if(!searchData){searchData=await searchFixture(core,emptyReminderRegistry());searchBytes=await encryptOsBackup(searchData.wire,phrase);evidence.searchFixtureSha256=sha(searchBytes);}return searchBytes;};
 const prepareRestore=async()=>{if(!restoreWire){restoreWire=await restorationFixture(core,emptyReminderRegistry());restoreBytes=await encryptOsBackup(restoreWire,phrase);evidence.restoreFixtureSha256=sha(restoreBytes);}return restoreBytes;};
 let pdfVolumeBytes,pdfVolume;
 const preparePdfVolume=async()=>{if(!pdfVolumeBytes){pdfVolume=await pdfVolumeFixture(core,emptyReminderRegistry());pdfVolumeBytes=await encryptOsBackup(pdfVolume.wire,phrase);evidence.pdfVolumeFixtureSha256=sha(pdfVolumeBytes);}return pdfVolumeBytes;};
 const config=JSON.parse(await readFile('vercel.json','utf8'));
 const headers=Object.fromEntries(config.headers[0].headers.map(h=>[h.key,h.value]));
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(4193,'127.0.0.1',ok);});
 const origin='http://127.0.0.1:'+server.address().port;
 execFileSync(process.execPath,['scripts/build-os17-release.mjs',root],{stdio:'inherit',env:{...process.env,VITE_FACTEA_OS_QUAL_ORIGIN:origin,VITE_FACTEA_PES_IMPORT:'1',VITE_FACTEA_PES_CREDIT:'1',VITE_FACTEA_PES_STALE_QUOTE:'1'}});
 const oldHead='c0e7c109df81e4c0b1b7ee5bf515c3dd02f2953a';
 const oldSource=join(dir,'previous-source'),oldRoot=join(dir,'factea-os17-app-previous');
 try{execFileSync('git',['cat-file','-e',oldHead+'^{commit}']);}
 catch{execFileSync('git',['fetch','--no-tags','--depth=1','origin',oldHead],{stdio:'inherit',timeout:90000});}
 for(const name of ['package.json','package-lock.json'])assert.deepEqual(execFileSync('git',['show',oldHead+':'+name]),await readFile(name));
 await mkdir(oldSource);
 execFileSync('git',['archive','--format=tar','--output='+join(dir,'previous.tar'),oldHead]);
 execFileSync('tar',['-xf',join(dir,'previous.tar'),'-C',oldSource]);
 await symlink(resolve('node_modules'),join(oldSource,'node_modules'),'dir');
 execFileSync(process.execPath,['scripts/build-os17-release.mjs',oldRoot],{cwd:oldSource,stdio:'inherit',env:{...process.env,VITE_FACTEA_OS_QUAL_ORIGIN:origin}});
 const readPrecache=async(r)=>JSON.parse(await readFile(join(r,'precache.json'),'utf8'));
 const previousManifest=await readPrecache(oldRoot),candidateManifest=await readPrecache(root);
 assert.notEqual(previousManifest.cache,candidateManifest.cache,'Two independently built actual asset graphs required');
 evidence.updateBuilds={oldHead,head,oldCache:previousManifest.cache,newCache:candidateManifest.cache};
 transactionLab=await createViteServer({mode:'development',server:{host:'127.0.0.1',port:4194,strictPort:true,hmr:false}});await transactionLab.listen();
 const transactionOrigin='http://127.0.0.1:4194';
 const labPage=await readFile('labs/factea-pes/import-page.html');
 const bund=await build({entryPoints:['labs/factea-pes/import-page.mjs'],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
 assert.equal(bund.outputFiles.length,1);
 const manifest=await readFile(join(root,'precache.json')); evidence.buildManifestSha256=sha(manifest);
 server.on('request',async(req,res)=>{if(originUnavailable){deniedRequests++;req.socket.destroy();return;}try{
  assert.ok(['GET','HEAD'].includes(req.method));const url=new URL(req.url,origin);if(url.pathname==='/'&&req.method==='GET')rootNavigations++;
  // Independent minimal service-worker control; not FACTEA code.
  if(url.pathname.startsWith('/__pes-offline-control/')){
   const bodies={
    '/__pes-offline-control/':'<!doctype html><meta charset="utf-8"><h1>Offline control</h1><script src="/__pes-offline-control/install.js"></script>',
    '/__pes-offline-control/install.js':"navigator.serviceWorker.register('/__pes-offline-control/sw.js').catch(e=>document.body.dataset.error=String(e));",
    '/__pes-offline-control/sw.js':"const cache='pes-control-v1',path='/__pes-offline-control/';self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.add(path)).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(caches.open(cache).then(c=>c.match(path)).then(r=>r||fetch(e.request)));});"
   };
   const body=bodies[url.pathname];if(!body){res.writeHead(404);res.end();return;}
   res.writeHead(200,{...headers,'Content-Type':url.pathname.endsWith('.js')?'application/javascript':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:body);return;
  }
  if(url.pathname==='/__pes-import/'||url.pathname==='/__pes-import/app.mjs'){
   const html=url.pathname.endsWith('/'); const body=html?labPage:bund.outputFiles[0].contents;
   res.writeHead(200,{...headers,'Content-Type':html?'text/html; charset=utf-8':'application/javascript','Cache-Control':'no-store'});
   res.end(req.method==='HEAD'?undefined:body);return;
  }
  const p=resolve(servedRoot,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
  assert.ok(p.startsWith(servedRoot+sep));const b=await readFile(p);
  res.writeHead(200,{...headers,'Content-Type':extensions[extname(p)]??'application/octet-stream','Cache-Control':'no-store'});
  if(workerHttpTrace&&url.pathname==='/sw.js')workerHttpTrace.push({version:servedRoot===root?'candidate':'previous',sha256:sha(b),method:req.method});
  res.end(req.method==='HEAD'?undefined:b);
 }catch{res.writeHead(404);res.end();}});
 const worker=await fetch(origin+'/vendor/pdf.worker.min-CHFwMXne.mjs',{method:'HEAD'});
 assert.equal(worker.status,200);assert.match(worker.headers.get('content-type')??'',/^(application|text)\/javascript(?:;|$)/);
 browser=await pw[engine].launch();evidence.browserVersion=browser.version();
 // Independently test the harness under the same origin-denial conditions.
 evidence.offlineControl=[];
 for(let repeat=1;repeat<=3;repeat++){
  const result={repeat};evidence.offlineControl.push(result);
  const c=await browser.newContext();const p=await c.newPage();p.setDefaultTimeout(10000);
  await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  try{
   await p.goto(origin+'/__pes-offline-control/');await p.getByRole('heading',{name:'Offline control',exact:true}).waitFor();
   await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
   await p.reload({waitUntil:'domcontentloaded'});await p.getByRole('heading',{name:'Offline control',exact:true}).waitFor();
   assert.equal(await p.evaluate(async()=>!!(await (await caches.open('pes-control-v1')).match('/__pes-offline-control/'))),true);
   result.cacheVerified=true;
   deniedRequests=0;originUnavailable=true;await c.setOffline(true);
   try{await p.reload({waitUntil:'domcontentloaded'});await p.getByRole('heading',{name:'Offline control',exact:true}).waitFor();result.emulatedReload='PASS';}
   catch(error){result.emulatedReload='FAIL';result.emulationError=String(error);}
   await c.setOffline(false);
   await assert.rejects(fetch(origin+'/__pes-offline-control/?uncached='+repeat,{signal:AbortSignal.timeout(5000)}));
   await p.reload({waitUntil:'domcontentloaded'});await p.getByRole('heading',{name:'Offline control',exact:true}).waitFor();
   result.originOutageReload='PASS';result.deniedRequests=deniedRequests;assert.ok(deniedRequests>0);
  }catch(error){result.failure=String(error);}
  finally{originUnavailable=false;await c.setOffline(false);await c.close();console.log('PES_OFFLINE_CONTROL '+JSON.stringify({engine,...result}));}
 }

 const attempts=[['PES-01.05',null,null],['PES-01.06',null,null],['PES-01.01',120,24],['PES-01.04',90,18],['PES-02.01',null,null],['PES-01.03',null,null],['PES-05.01',null,null],['PES-07.02',1,null],['PES-05.03',null,null],['PES-05.04',null,null],['PES-03.05',null,null],['PES-03.04',90,14],['PES-03.06',120,24],['PES-08.06',null,null],['PES-08.01',null,null],['PES-01.02',90,16],['PES-05.02',null,null],['PES-05.05',null,null],['PES-03.01',null,null],['PES-03.02',null,null],['PES-03.03',null,null],['PES-08.03',null,null],['PES-07.01',3,null],['PES-07.05',5,null],['PES-06.02',20,5],['PES-02.02',120,24],['PES-02.03',null,null],['PES-02.04',null,null],['PES-06.03',25,6],['PES-04.04',120,24],['PES-08.02',null,null],['PES-02.06',25,5],['PES-08.04',null,null],['PES-04.03',90,16],['PES-04.01',null,null],['PES-04.02',45,8],['PES-07.04',5,null],['PES-02.05',null,null],['PES-04.06',null,null],['PES-04.05',null,null],['PES-08.05',null,null],['PES-07.03',1,null],['PES-07.06',120,null],['PES-06.06',null,null],['PES-06.04',null,null],['PES-06.05',null,null]];
 for(const [id,budget,actionBudget] of attempts)for(let repeat=1;repeat<=3;repeat++){
  const row={id,repeat,status:'FAIL',errors:[],external:[],reentries:0,observed:{}};
  evidence.runs.push(row);
  const context=await browser.newContext({viewport:evidence.viewport,acceptDownloads:true});
  await context.route('**/*',r=>{const u=r.request().url();
   if(id==='PES-05.04'&&u===transactionOrigin+'/pes-atomic.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FACTEA LAB · Interruption</title><main><h1>FACTEA LAB · Interruption</h1><button disabled>Interrompre le transfert</button><p><output></output></p></main>'});
   if(id==='PES-03.05'&&u===transactionOrigin+'/pes-race.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><title>FACTEA LAB · Deux onglets</title><main><h1>FACTEA LAB · Deux onglets</h1><button disabled>Confirmer le devis</button><p><output></output></p></main>'});
   if(['PES-05.04','PES-03.05','PES-04.01','PES-03.04'].includes(id)&&u.startsWith(transactionOrigin+'/')&&r.request().method()==='GET')return r.continue();
   return u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:')?r.continue():(row.external.push(new URL(u).origin),r.abort());});
  const page=await context.newPage(); page.setDefaultTimeout(20000);
  page.on('pageerror',error=>row.errors.push(error.message));page.on('crash',()=>row.errors.push('browser crash'));
  const btn=n=>page.getByRole('button',{name:n,exact:true}), headRx=n=>page.getByRole('heading',{name:n,exact:true});
  const fill=(n,v)=>page.getByLabel(n,{exact:true}).fill(v);
  let actions=0;
  const click=async l=>{actions++;await l.click();};
  const entry=async(n,v)=>{actions++;await fill(n,v);};
  const final=async()=>{page.once('dialog',d=>{actions++;return d.accept()});await click(btn('Finaliser'));await page.getByRole('heading',{name:/^Facture · F-/}).waitFor();};
  const newInvoice=async()=>{await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Facture',exact:true}));await entry('Client','CLIENT FICTIF PES');await entry('Objet','Vente fictive 20 unités');await entry('Désignation 1','Article A fictif');await entry('Quantité','20');await entry('Prix HT','150');};
  const db=()=>page.evaluate(async()=>{const no='facture-pwa-production-r9';const d=await new Promise((ok,bad)=>{const q=indexedDB.open(no);q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error);});try{return await new Promise((ok,bad)=>{const t=d.transaction(['documents','counters'],'readonly'),x=t.objectStore('documents').getAll(),y=t.objectStore('counters').getAll();t.oncomplete=()=>ok({documents:x.result,counters:y.result});t.onerror=()=>bad(t.error);});}finally{d.close();}});
    const raw=(p=page)=>p.evaluate(async()=>{
     const db=await new Promise((ok,bad)=>{const r=indexedDB.open('facture-pwa-production-r9');r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
     try{
      const snap=await new Promise((ok,bad)=>{const stores=Array.from(db.objectStoreNames).sort(),tx=db.transaction(stores,'readonly'),rows={};tx.onabort=()=>bad(tx.error);tx.oncomplete=()=>ok({version:db.version,rows});for(const n of stores){const st=tx.objectStore(n),k=st.getAllKeys(),v=st.getAll();let pending=2;const finish=()=>{if(--pending===0)rows[n]=k.result.map((key,i)=>[key,v.result[i]])};k.onsuccess=finish;v.onsuccess=finish}});
      const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join(''),hashes={};
      for(const n of Object.keys(snap.rows).sort()){const values=[];for(const [key,value] of snap.rows[n]){if(n==='pdfArchives'){const {bytes,...meta}=value;values.push([key,{...meta,bytesSha:await sha(bytes)}])}else values.push([key,value])}hashes[n]=await sha(new TextEncoder().encode(JSON.stringify(values,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)))}return {version:snap.version,hashes};
     }finally{db.close()}
    });
  const memoryState=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const r=indexedDB.open('facture-pwa-production-r9');r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{return await new Promise((ok,bad)=>{const tx=d.transaction(['settings','catalog','clients','documents'],'readonly'),a=tx.objectStore('settings').get('r16-business-state-v1'),b=tx.objectStore('catalog').getAll(),c=tx.objectStore('clients').getAll(),e=tx.objectStore('documents').getAll();tx.oncomplete=()=>ok({state:a.result,catalog:b.result,clients:c.result,documents:e.result});tx.onabort=()=>bad(tx.error);tx.onerror=()=>bad(tx.error);});}finally{d.close();}});
  const shot=async()=>{const file=id+'-r'+repeat+'.png';const bytes=await page.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});row.screenshot={file,sha256:sha(bytes)};};
  let start,environmentBlocked=false;
  try{
   if(id==='PES-02.01'){
    row.scope='isolated-lab-calculation';
    await page.goto(origin+'/__pes-import/');await headRx('Import multiarticles').waitFor();
    start=performance.now();
    for(const [label,value] of [['Quantité A','100'],['Prix unitaire HT A','80'],['Quantité B','50'],['Prix unitaire HT B','120'],['Frais communs HT','2100']])await entry(label,value);
    const calculate=btn('Ventiler au prorata de la valeur'), output=page.locator('#result');
    await click(calculate);await output.waitFor({state:'visible'});
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    const expected={goodsMinor:'1400000',feesMinor:'210000',totalMinor:'1610000',items:[{id:'A',goodsMinor:'800000',feesMinor:'120000',totalMinor:'920000',unitMinor:'9200'},{id:'B',goodsMinor:'600000',feesMinor:'90000',totalMinor:'690000',unitMinor:'13800'}]};
    const actual=JSON.parse(await output.getAttribute('data-proof'));
    assert.deepEqual(actual,expected);
    assert.match(clean(await output.innerText()),/Coût total HT : 16[ .,]?100[,.]00/);
    await shot();
    await click(calculate);assert.equal(await output.getAttribute('data-proof'),JSON.stringify(actual));
    await entry('Quantité B','0');await click(calculate);await page.getByText('Quantité entière strictement positive requise.',{exact:true}).waitFor();
    assert.ok(await output.isHidden());assert.equal(await output.getAttribute('data-proof'),null);
    await page.reload();await headRx('Import multiarticles').waitFor();assert.ok(await output.isHidden());
    assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);
    row.observed={...actual,repeatStable:true,zeroQuantityRefused:true,notPersisted:true};
    const labShot=id+'-r'+repeat+'-allocation.png';
    const bytes=await readFile(join(out,row.screenshot.file));await writeFile(join(out,labShot),bytes);
    row.allocationProof={file:labShot,sha256:sha(bytes)};
    row.allocation=row.observed;
   }
   if(id==='PES-04.01'){
    row.scope='isolated-cash-domain-browser-lab';
    await page.goto(transactionOrigin+'/labs/factea-pes/cash-forecast.html');await headRx('FACTEA LAB · Trésorerie').waitFor();start=performance.now();
    const cashInputs=[['Caisse initiale DH','5000'],['Encaissement réel DH','1200'],['Décaissement réel DH','1800'],['Créance à recevoir DH','2040'],['Échéance à payer DH','1000']];row.fixtureSha256=sha(JSON.stringify(cashInputs));
    for(const [label,v] of cashInputs)await entry(label,v);
    const state=async()=>{
     const result=page.locator('output[data-proof]'),error=page.getByRole('alert');
     await result.or(error).first().waitFor();if(await error.isVisible())throw Error(await error.innerText());
     return JSON.parse(await result.getAttribute('data-proof'));
    };
    await click(btn('Calculer'));const actual=await state();assert.equal(actual.forecast,null);
    assert.deepEqual(actual,{openingMinor:'500000',actual:{status:'DOCUMENTED_EVENTS',closingMinor:'440000',unpaidNotInCashForecast:true,rows:[{id:'receipt',amount:'120000',certainty:'CONFIRMED',balanceMinor:'620000'},{id:'payment',amount:'180000',certainty:'CONFIRMED',balanceMinor:'440000'}],unpaid:['204000','100000']},forecast:null});
    assert.equal(await page.getByText(/^Prévision/).count(),0);
    actions++;await page.getByRole('checkbox',{name:'Inclure les flux supposés',exact:true}).check();
    await click(btn('Calculer'));const projected=await state();assert.deepEqual(projected.actual,actual.actual);
    assert.deepEqual(projected.forecast,{status:'SIMULATION',closingMinor:'544000',assumed:[{id:'collect',amount:'204000',certainty:'ASSUMED',balanceMinor:'644000'},{id:'settle',amount:'100000',certainty:'ASSUMED',balanceMinor:'544000'}],unpaid:['0','0']});
    // fr-MA can group thousands with a dot; normalize it only in a complete DH amount.
    const visible=(await page.locator('output p').allTextContents()).map(line=>clean(line).replace(/(\d)[.](?=\d{3},\d{2} DH$)/,'$1 '));
    assert.deepEqual(visible,['Caisse réelle : 4 400,00 DH','Créance non encaissée : 2 040,00 DH','Échéance non payée : 1 000,00 DH','Prévision (encaissement intégral supposé) : 5 440,00 DH']);
    const noWrite=await page.evaluate(async()=>localStorage.length===0&&sessionStorage.length===0&&(await indexedDB.databases()).length===0);assert.equal(noWrite,true);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;row.observed={actualMinor:440000,forecastMinor:544000,receivableMinor:204000,dueMinor:100000,confirmedFlows:2,assumedFlows:2,actualUnchanged:true,explicitAssumption:true,noWrite:true};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   if(id==='PES-03.04'){
    row.scope='isolated-db16-browser-lab';row.fixtureSha256=sha(JSON.stringify(core));
    await page.goto(transactionOrigin+'/labs/factea-pes/quote-direct.html');await headRx('FACTEA LAB · Simulation vers devis').waitFor();
    const client=await page.evaluate(async core=>(await import('/labs/factea-pes/quote-direct-browser.mjs')).boot(core),core);
    start=performance.now();actions++;await page.getByLabel('Client',{exact:true}).selectOption(client);
    await entry('Objet','Devis après simulation');await entry('Désignation','Lot fictif');actions++;await page.getByLabel('TVA',{exact:true}).selectOption('20');
    await click(btn('Prévisualiser le devis'));
    const checkOutput=async message=>{
     const result=page.getByText(message,{exact:true}),error=page.getByRole('alert');
     await result.or(error).first().waitFor();if(await error.isVisible())throw Error(await error.innerText());await result.waitFor();
    };
    await checkOutput('Quantité reprise : 8 · Prix HT repris : 250 DH · TTC : 2400 DH');
    const file=id+'-r'+repeat+'-preview.png',bytes=await page.screenshot({path:join(out,file),animations:'disabled'});row.extraProof={file,sha256:sha(bytes)};
    await click(btn('Confirmer le brouillon'));await checkOutput('Brouillon sans numéro et reçu enregistrés');
    const result=JSON.parse(await page.locator('output').getAttribute('data-proof'));
    assert.deepEqual(result,{quantity:8,unitPriceHT:250,vatRate:20,ht:200000,vat:40000,ttc:240000,oneDraft:true,oneReceipt:true,withoutNumber:true,noWriteBeforeConfirm:true,otherRecordsUnchanged:true});
    actions++;await page.reload();const reloadExact=await page.evaluate(async()=>(await import('/labs/factea-pes/quote-direct-browser.mjs')).reopen());
    await checkOutput('Réouverture vérifiée : brouillon sans numéro et reçu');assert.equal(reloadExact,true);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;row.observed={...result,reloadExact};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   if(id==='PES-03.05'){
    row.scope='isolated-db16-browser-lab';row.fixtureSha256=sha(JSON.stringify(core));
    const other=await context.newPage(),pages=[page,other],labUrl=transactionOrigin+'/pes-race.html';
    other.on('pageerror',e=>row.errors.push(e.message));other.on('crash',()=>row.errors.push('browser crash'));
    let release,arrivals=0;const barrier=new Promise(ok=>{release=ok});
    await context.exposeFunction('pesConfirmBarrier',async()=>{if(++arrivals===2)release();await barrier;});
    await Promise.all(pages.map(p=>p.goto(labUrl)));await headRx('FACTEA LAB · Deux onglets').waitFor();start=performance.now();
    const fixture=await page.evaluate(async core=>(await import('/labs/factea-pes/quote-concurrent-browser.mjs')).prepare(core),core);
    await Promise.all(pages.map(p=>p.evaluate(async f=>(await import('/labs/factea-pes/quote-concurrent-browser.mjs')).arm(f),fixture)));
    actions+=2;await Promise.all(pages.map(p=>p.getByRole('button',{name:'Confirmer le devis',exact:true}).click()));
    const outcomes=await Promise.all(pages.map(async p=>{const output=p.locator('output[data-result]');await output.waitFor();return {code:await output.getAttribute('data-result'),message:await output.innerText()};}));
    assert.equal(arrivals,2);assert.equal(outcomes.filter(x=>x.code==='CREATED'&&x.message==='Devis créé').length,1,JSON.stringify(outcomes));
    const secondary=outcomes.find(x=>x.code!=='CREATED');
    assert.ok(secondary?.code==='ALREADY_APPLIED'&&secondary.message==='Déjà confirmé : aucun second devis'||secondary?.code==='CONFLICT'&&secondary.message.includes('aucune seconde écriture'),JSON.stringify(outcomes));
    const expected=await page.evaluate(async f=>(await import('/labs/factea-pes/quote-concurrent-browser.mjs')).verify(f),fixture);
    row.raceProofs=[];
    for(const [i,p] of pages.entries()){
     const file=id+'-r'+repeat+'-outcome-'+(i+1)+'.png',bytes=await p.screenshot({path:join(out,file),animations:'disabled'});
     row.raceProofs.push({file,sha256:sha(bytes)});
    }
    actions+=2;await Promise.all(pages.map(p=>p.reload()));
    await Promise.all(pages.map(p=>p.evaluate(async x=>(await import('/labs/factea-pes/quote-concurrent-browser.mjs')).reopen(x),expected)));
    await Promise.all(pages.map(p=>p.getByText('Réouverture vérifiée : un devis, un reçu, aucun doublon',{exact:true}).waitFor()));
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={tabs:2,simultaneousBarrier:true,draftCount:1,receiptCount:1,otherRecordsUnchanged:true,secondWriteRefused:true,reloadBothExact:true,secondary:secondary.code};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   if(id==='PES-05.04'){
    row.scope='isolated-db16-browser-lab';row.fixtureSha256=sha(JSON.stringify(core));
    await page.goto(transactionOrigin+'/pes-atomic.html');await headRx('FACTEA LAB · Interruption').waitFor();start=performance.now();
    await page.evaluate(async core=>(await import('/labs/factea-pes/quote-atomic-browser.mjs')).prepare(core),core);
    const waitForAtomicOutcome=async expected=>{
     const completed=page.getByText(expected,{exact:true}),error=page.getByRole('alert');
     await completed.or(error).first().waitFor();
     if(await error.isVisible())throw Error(await error.innerText());
     await completed.waitFor();
    };
    await click(btn('Interrompre le transfert'));await waitForAtomicOutcome('Transaction interrompue : aucun devis ni reçu ajouté');
    await click(btn('Reprendre la même opération'));await waitForAtomicOutcome('Reprise et rejeu contrôlés : un devis, un reçu');
    const proof=await page.evaluate(async()=>(await import('/labs/factea-pes/quote-atomic-browser.mjs')).proof());
    actions++;await page.reload();const reloadExact=await page.evaluate(async()=>(await import('/labs/factea-pes/quote-atomic-browser.mjs')).afterReload());
    await page.getByText('Rechargement vérifié : un devis, un reçu, aucun doublon',{exact:true}).waitFor();
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;row.observed={...proof,reloadExact};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   const chosen=id==='PES-03.06'?await prepareStaleQuote():creditCases.includes(id)?await prepareCredit(id):id==='PES-02.01'?await prepareImport():id==='PES-05.02'?await prepareRestore():id==='PES-06.02'?await prepareSearch():(id==='PES-07.03'||id==='PES-07.06')?await prepareVolume():id==='PES-06.03'?await prepareClient():id==='PES-02.06'?await prepareArticles():id==='PES-07.04'?await preparePdfVolume():id==='PES-02.05'?await prepareStockRefusal():(stockCases.includes(id)||id==='PES-04.04')?await prepareStock():fixture;
   row.fixtureSha256=sha(chosen);
   if(id==='PES-08.06')servedRoot=oldRoot;
   await page.goto(origin);await headRx('Récupérer votre historique').waitFor();
   await page.getByLabel('Choisir une copie V16').setInputFiles({name:'pes-v16.factea',mimeType:'application/octet-stream',buffer:Buffer.from(chosen)});
   await fill('Phrase secrète de la copie',phrase); await btn('Vérifier la copie V16').click();
   await page.getByText(/Copie V16 authentifiée :/).waitFor();await page.getByRole('checkbox').check();
   await fill('Phrase secrète de la copie',phrase);await btn('Récupérer et ouvrir FACTEA').click();
   const home=headRx('Mon espace de travail'), alert=page.locator('.os-admission [role="alert"]');
   await home.or(alert).first().waitFor();if(await alert.isVisible())throw Error('ADMISSION: '+await alert.innerText());await home.waitFor();
   const baseline=await db(),prior=new Set(baseline.documents.map(d=>d.id));
   function newRecord(snap){
    assert.deepEqual(snap.documents.filter(d=>prior.has(d.id)), baseline.documents);
    const added=snap.documents.filter(d=>!prior.has(d.id));assert.equal(added.length,1);return added[0];
   }
   if(creditCases.includes(id)){
    row.scope='integrated-credit-return-qa-only';
    const full=id==='PES-01.06',fixtureCredit=creditData[id],invoice=fixtureCredit.invoice,articleId='pes-restore-stock-01';
    const details=()=>page.evaluate(async()=>{
     const db=await new Promise((ok,bad)=>{const req=indexedDB.open('facture-pwa-production-r9');req.onupgradeneeded=()=>req.transaction.abort();req.onsuccess=()=>ok(req.result);req.onerror=()=>bad(req.error)});
     try{return await new Promise((ok,bad)=>{const tx=db.transaction(['settings','pdfArchives'],'readonly'),st=tx.objectStore('settings'),k=st.getAllKeys(),v=st.getAll(),p=tx.objectStore('pdfArchives').getAllKeys();tx.oncomplete=()=>ok({settings:Object.fromEntries(k.result.map((key,i)=>[key,v.result[i]])),pdfKeys:p.result});tx.onabort=()=>bad(tx.error);});}finally{db.close();}
    });
    const openInvoice=async()=>{
     await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));
     await headRx('Historique').waitFor();
     await entry('Rechercher un document',invoice.number);
     const target=page.locator('.history-row').filter({hasText:invoice.number});
     await target.waitFor({state:'visible'});
     assert.equal(await page.locator('.history-row').count(),1);assert.equal(await target.count(),1);
     assert.ok((await target.locator('small').first().innerText()).startsWith(invoice.number+' · '));
     await click(target);
     await headRx('Facture · '+invoice.number).waitFor();
    };
    const openCredit=async()=>{await click(btn('Ouvrir l’avoir QA'));await headRx('Avoir de recette QA').waitFor();};
    const fillReturn=async(q)=>{await entry('Quantité physiquement retournée',q);actions++;await page.getByLabel('Je confirme le retour fictif').check();};
    const submit=()=>click(btn('Enregistrer l’avoir QA'));
    await openInvoice();
    await click(btn('PDF / Partager'));await page.getByRole('heading',{name:'PDF · V1',exact:true}).waitFor();
    await page.locator('canvas[data-ready="true"]').waitFor();
    await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
    await click(btn('Retour aux versions'));await click(btn('Retour'));await headRx('Facture · '+invoice.number).waitFor();
    const creditCatalog=(await memoryState()).catalog;
    const before=await raw(),original=await details(),business=original.settings['r16-business-state-v1'];
    assert.ok(original.pdfKeys.includes(JSON.stringify([invoice.id,1])));assert.equal(business.qaCredits,undefined);
    assert.deepEqual(baseline.documents.find(x=>x.id===invoice.id).payments,invoice.payments);
    assert.equal(stockValuationReport(business,creditCatalog,baseline.documents).items.find(x=>x.articleId===articleId).quantityMilli,80000);
    actions=0;start=performance.now();
    await openCredit();await fillReturn('21');await submit();
    await page.getByRole('alert').filter({hasText:/Quantité de retour supérieure/}).waitFor();
    assert.deepEqual(await raw(),before);
    await fillReturn(full?'20':'2');assert.deepEqual(await raw(),before);
    await submit();const visible=page.locator('[data-qa-credit]'),issueError=page.getByRole('alert');
    await visible.or(issueError).first().waitFor();
    if(await issueError.isVisible())throw Error('QA_CREDIT_COMMIT_REFUSED: '+await issueError.innerText());
    await visible.waitFor();
    const after=await raw(),saved=await details(),s=saved.settings['r16-business-state-v1'],[note]=s.qaCredits;
    assert.equal(s.qaCredits.length,1);
    assert.deepEqual({...after.hashes,settings:before.hashes.settings},before.hashes);
    assert.notEqual(after.hashes.settings,before.hashes.settings);
    const omit=(o)=>Object.fromEntries(Object.entries(o).filter(([k])=>k!=='r16-business-state-v1'));
    assert.deepEqual(omit(saved.settings),omit(original.settings));assert.deepEqual(await db(),baseline);
    assert.deepEqual(s.profile,business.profile);
    assert.deepEqual(s.stock.movements.slice(0,-1),business.stock.movements);
    assert.deepEqual(s.valuation.register.records.slice(0,-1),business.valuation.register.records);
    const movement=s.stock.movements.at(-1),proof=s.valuation.register.records.at(-1);
    assert.deepEqual([movement.id,movement.kind,movement.articleId,movement.quantityMilli],[note.returnId,'IN',articleId,full?20000:2000]);
    assert.deepEqual([proof.movementId,proof.proof.goods.reference,proof.proof.goods.amountCents],[note.returnId,'pes-r69-delivery',full?184000:18400]);
    assert.equal(note.kind,'QA_NON_FISCAL_CREDIT');assert.equal(note.invoiceId,invoice.id);assert.equal(note.invoiceNumber,invoice.number);assert.equal(note.issueId,'pes-r69-delivery');
    const balance=stockValuationReport(s,creditCatalog,baseline.documents).items.find(x=>x.articleId===articleId);
    const amounts=[note.htCents,note.vatCents,note.ttcCents,note.receivableCents,note.clientCreditCents,note.paidCents,note.returnedCostCents,note.refundCents,balance.quantityMilli,balance.valueCents];
    assert.deepEqual(amounts,full?[300000,60000,360000,0,360000,360000,184000,0,100000,920000]:[30000,6000,36000,204000,0,120000,18400,0,82000,754400]);
    async function screenAmounts(){
     const expected=[['ttc',note.ttcCents],['receivable',note.receivableCents],['client',note.clientCreditCents],['returned',note.returnedCostCents]];
     for(const [key,cents] of expected)assert.equal(await visible.locator('[data-qa-credit-field="'+key+'"]').textContent(),(cents/100).toFixed(2)+' DH');
    }
    await screenAmounts();
    await page.reload({waitUntil:'domcontentloaded'});actions++;await home.waitFor();
    await openInvoice();await openCredit();await visible.waitFor();await screenAmounts();
    assert.deepEqual(await raw(),after);
    await fillReturn(full?'20':'2');await submit();await page.getByRole('alert').filter({hasText:/aucun doublon/}).waitFor();
    assert.deepEqual(await raw(),after);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={amounts,overReturnNoWrite:true,oneCreditOneStockReturn:true,originalInvoiceAndPaymentsUnchanged:true,originalPdfUnchanged:true,unrelatedStateUnchanged:true,duplicateRefusedAfterReload:true};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   if(id==='PES-02.01'){
    row.scope='integrated-import-receipt-qa-only';
    const before=await raw(),old=await memoryState();
    const reference='PES-IMPORT-02-01';
    const openImport=async()=>{await click(page.locator('[data-os-module="stock"]'));await headRx('Gestion des stocks').waitFor();await click(btn('Réception import multiarticles'));await headRx('Réception import multiarticles').waitFor();};
    const fillReceipt=async(quantityB,ref=reference)=>{
     await entry('Référence achat',ref);
     for(const [i,article,quantity,price] of [[1,importA,'100','80'],[2,importB,quantityB,'120']]){
      actions++;await page.getByLabel('Article '+i,{exact:true}).selectOption(article);
      await entry('Quantité '+i,quantity);await entry('Prix HT '+i,price);
     }
     await entry('Frais communs HT','2100');
    };
    actions=0;start=performance.now();
    await openImport();await fillReceipt('51');await click(btn('Vérifier la réception'));
    await page.getByRole('region',{name:'Ventilation des frais'}).waitFor();await click(btn('Confirmer la réception'));
    await page.getByRole('alert').filter({hasText:/Stock négatif ou hors limite/}).waitFor();
    assert.deepEqual(await raw(),before,'Second line refusal must leave first line and all stores untouched');
    await entry('Quantité 2','50');await click(btn('Vérifier la réception'));
    const preview=page.getByRole('region',{name:'Ventilation des frais'});await preview.waitFor();
    const rendered=clean(await preview.innerText());
    assert.match(rendered,/16[ .]?100[,.]00/);assert.match(rendered,/1[ .]?200[,.]00/);assert.match(rendered,/900[,.]00/);
    assert.match(rendered,/92[,.]00/);assert.match(rendered,/138[,.]00/);
    assert.deepEqual(await raw(),before,'Preview must not write');
    await click(btn('Confirmer la réception'));
    await page.getByRole('status').filter({hasText:'Réception import enregistrée : '+reference+'.'}).waitFor();
    const saved=await memoryState(),committed=await raw(),s=saved.state,records=s.valuation.register.records.slice(old.state.valuation.register.records.length);
    assert.deepEqual({...committed.hashes,settings:before.hashes.settings},before.hashes);
    assert.notEqual(committed.hashes.settings,before.hashes.settings);
    assert.deepEqual(s.profile,old.state.profile);
    assert.deepEqual(s.stock.movements.slice(0,-2),old.state.stock.movements);
    assert.deepEqual(s.valuation.register.records.slice(0,-2),old.state.valuation.register.records);
    assert.equal(records.length,2);
    assert.deepEqual(s.stock.movements.slice(-2).map(m=>[m.articleId,m.quantityMilli,m.reason]),[[importA,100000,'Achat import '+reference],[importB,50000,'Achat import '+reference]]);
    const costs=records.map(r=>{assert.equal(r.kind,'RECEIPT');assert.equal(r.proof.goods.reference,reference);assert.equal(r.proof.direct[0].reference,reference);const t=receiptTotals(r.proof);return [t.goodsCents,t.directCents,t.totalCents];});
    assert.deepEqual(costs,[[800000,120000,920000],[600000,90000,690000]]);
    await fillReceipt('50',reference.toLowerCase());await click(btn('Vérifier la réception'));await click(btn('Confirmer la réception'));
    await page.getByRole('alert').filter({hasText:/référence achat a déjà été réceptionnée/}).waitFor();
    assert.deepEqual(await raw(),committed);
    await page.reload({waitUntil:'domcontentloaded'});actions++;await home.waitFor();
    await click(page.locator('[data-os-module="stock"]'));await headRx('Gestion des stocks').waitFor();
    const valueA=page.locator('.stock-item').filter({hasText:'PES import article A'}),valueB=page.locator('.stock-item').filter({hasText:'PES import article B'});
    await valueA.waitFor();await valueB.waitFor();assert.match(clean(await valueA.innerText()),/9[ .]?200[,.]00/);assert.match(clean(await valueB.innerText()),/6[ .]?900[,.]00/);
    assert.deepEqual(await raw(),committed);
    assert.deepEqual(await memoryState(),saved);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={costs,quantityMilli:[100000,50000],unitCostMinor:[9200,13800],totalMinor:1610000,reference,previewNoWrite:true,partialRefused:true,duplicateRefused:true,otherStoresUnchanged:true,reloadExact:true};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
   }
   if(id==='PES-08.06'){
    row.scope='actual-os17-cache-transition-same-schema'; actions=0;start=performance.now();
    const verifyCache=async manifest=>{
     const index=manifest.manifest.find(x=>x.url==='/index.html');assert.ok(index);
     await page.waitForFunction(async name=>navigator.serviceWorker.controller?.state==='activated'&&(await caches.keys()).includes(name),manifest.cache);
     const result=await page.evaluate(async ({cache,url})=>{
      const c=await caches.open(cache),r=await c.match(url);
      return {entries:(await c.keys()).length,indexSha:r?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join(''):null};
     },{cache:manifest.cache,url:index.url});
     assert.deepEqual(result,{entries:manifest.manifest.length,indexSha:index.sha256});
    };
    await verifyCache(previousManifest);
    const before=await raw();
    servedRoot=root;
    const targetScript=sha(await readFile(join(root,'sw.js')));
    assert.notEqual(targetScript,sha(await readFile(join(oldRoot,'sw.js'))));
    const servedScript=await fetch(origin+'/sw.js',{cache:'no-store'});
    assert.equal(servedScript.status,200);assert.equal(sha(Buffer.from(await servedScript.arrayBuffer())),targetScript);
    workerHttpTrace=[];
    actions++;
    let transition;
    try {
     transition=await page.evaluate(async ({cache,count})=>{
      const sw=navigator.serviceWorker,r=await sw.getRegistration(),old=sw.controller;
      if(!r||!old)throw Error('Missing previous controller');
      const events=[],watched=new Set();
      const record=(event)=>{if(events.length<32)events.push({event,active:r.active?.state??null,installing:r.installing?.state??null,waiting:r.waiting?.state??null,controller:sw.controller?.state??null,changed:sw.controller!==old});};
      const watch=()=>{for(const w of [r.installing,r.waiting,r.active,sw.controller])if(w&&!watched.has(w)){
       watched.add(w);w.addEventListener('statechange',()=>record('worker:'+w.state));
      }};
      sw.addEventListener('controllerchange',()=>{record('controllerchange');watch();});
      r.addEventListener('updatefound',()=>{record('updatefound');watch();});watch();record('before-update');
      let updateError=null,updateResolved=false;
      r.update().then(()=>{updateResolved=true;record('update-resolved');watch();},e=>{updateError=String(e);record('update-error');});
      const deadline=performance.now()+45000;
      let keys=[];
      while(performance.now()<deadline&&!updateError){
       watch();keys=await caches.keys();const c=sw.controller;
       if(c&&c!==old&&c===r.active&&c.state==='activated'&&keys.includes(cache)){
        const entries=(await (await caches.open(cache)).keys()).length;
        if(entries===count&&c===sw.controller&&c===r.active&&c.state==='activated'){
         record('verified-activated');return {activated:true,entries,events,keys,updateResolved};
        }
       }
       await new Promise(ok=>setTimeout(ok,100));
      }
      record('deadline');
      return {activated:false,events,keys,updateResolved,updateError};
     },{cache:candidateManifest.cache,count:candidateManifest.manifest.length});
     row.workerTransition={...transition,requests:workerHttpTrace};
     console.log('PES_PWA_UPDATE '+JSON.stringify({engine,repeat,...row.workerTransition}));
     assert.ok(transition.activated,'No new controlling worker: '+JSON.stringify(row.workerTransition));
     assert.ok(workerHttpTrace.some(x=>x.method==='GET'&&x.version==='candidate'&&x.sha256===targetScript),'Browser did not fetch the exact candidate worker');
    } finally {workerHttpTrace=null;}
    await verifyCache(candidateManifest);await verifyCache(previousManifest);
    actions++;await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();assert.deepEqual(await raw(),before);
    originUnavailable=true;deniedRequests=0;
    await assert.rejects(fetch(origin+'/__pes-update-offline?repeat='+repeat,{signal:AbortSignal.timeout(5000)}));assert.ok(deniedRequests>0);
    const useEmulation=engine==='chromium';
    if(!useEmulation)assert.ok(evidence.offlineControl.every(x=>x.emulatedReload==='FAIL'&&x.originOutageReload==='PASS'));
    await context.setOffline(useEmulation);
    actions++;await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();await verifyCache(candidateManifest);assert.deepEqual(await raw(),before);
    const file=id+'-r'+repeat+'-offline.png',bytes=await page.screenshot({path:join(out,file),animations:'disabled'});
    row.extraProof={file,sha256:sha(bytes)};
    await context.setOffline(false);originUnavailable=false;
    const online=await fetch(origin+'/precache.json',{cache:'no-store'});assert.equal(online.status,200);assert.equal((await online.json()).cache,candidateManifest.cache);
    actions++;await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();await verifyCache(candidateManifest);assert.deepEqual(await raw(),before);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={...evidence.updateBuilds,offlineMode:useEmulation?'browser-offline':'origin-outage-control',databaseVersion:before.version,onlineExact:true,offlineExact:true,reconnectExact:true,previousCacheRetained:true,incompatibleWriterTested:false};
    await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PARTIAL';continue;
   }
   if(id==='PES-06.04'||id==='PES-06.05'){
    const wider=id==='PES-06.05';
    const viewports=wider?[{width:768,height:1024},{width:1280,height:900}]:[{width:390,height:844},{width:430,height:932}],proofs=[],journeys=[];
    const checkpoint=async(v,state,controls)=>{
     const geometry=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth}));
     assert.equal(geometry.width,v.width);assert.equal(geometry.height,v.height);assert.ok(geometry.scrollWidth<=v.width+1&&geometry.bodyWidth<=v.width+1,'Horizontal overflow '+state+' '+JSON.stringify(geometry));
     const checks=[];
     for(const [name,locator] of controls){
      await locator.waitFor({state:'visible'});assert.equal(await locator.count(),1,name);assert.ok(await locator.isEnabled(),name);
      await locator.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
      const g=await locator.evaluate(el=>{const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,hit:!!h&&(h===el||el.contains(h)),visible:getComputedStyle(el).visibility==='visible'};});
      assert.ok(g.width>0&&g.height>0&&g.left>=-1&&g.right<=v.width+1&&g.top>=-1&&g.bottom<=v.height+1&&g.hit&&g.visible,'Essential control obscured '+state+' '+name+' '+JSON.stringify(g));checks.push({name,...g});
     }
     const file=id+'-r'+repeat+'-'+v.width+'-'+state+'.png',bytes=await page.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});
     proofs.push({viewport:v,state,geometry,checks,file,sha256:sha(bytes)});
    };
    const restart=async()=>{await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));};
    const created=async(before,type)=>{const snap=await db(),ids=new Set(before.documents.map(d=>d.id)),added=snap.documents.filter(d=>!ids.has(d.id));assert.equal(added.length,1);assert.deepEqual(snap.documents.filter(d=>ids.has(d.id)),before.documents);assert.equal(added[0].type,type);assert.equal(added[0].status,'FINALIZED');return added[0];};
    const create=type=>page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:type,exact:true});
    const begin=()=>click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));
    const ready=()=>page.waitForFunction(()=>{const b=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='PDF / Partager');return b.length===1&&!b[0].disabled});
    const fields=[['Client',page.getByLabel('Client',{exact:true})],['Objet',page.getByRole('textbox',{name:'Objet',exact:true})],['Désignation',page.getByRole('textbox',{name:'Désignation 1',exact:true})],['Quantité',page.getByLabel('Quantité',{exact:true})],['Prix HT',page.getByLabel('Prix HT',{exact:true})],['Finaliser',btn('Finaliser')]];
    actions=0;start=performance.now();
    for(const v of viewports){
     await page.setViewportSize(v);await restart();const preQuote=await db();
     await begin();await checkpoint(v,'quote-create',[['Devis',create('Devis')]]);await click(create('Devis'));await headRx('Devis · Brouillon').waitFor();
     await entry('Client','CLIENT FICTIF PES');await entry('Objet',(wider?'Devis large PES ':'Devis mobile PES ')+v.width);await entry('Désignation 1','Article A fictif');await entry('Quantité','20');await entry('Prix HT','150');
     await checkpoint(v,'quote-edit',fields);assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
     page.once('dialog',d=>{assert.match(d.message(),/Finaliser ce document/);actions++;return d.accept()});await click(btn('Finaliser'));await page.getByRole('heading',{name:/^Devis · .+-[0-9]{4}-[0-9]+$/}).waitFor();const quote=await created(preQuote,'DEVIS');await page.getByRole('status').filter({hasText:'Finalisé · '+quote.number}).waitFor();await ready();await checkpoint(v,'quote-final',[['PDF',btn('PDF / Partager')]]);
     await restart();const preInvoice=await db();await newInvoice();await final();const invoice=await created(preInvoice,'FACTURE');await page.getByRole('status').filter({hasText:'Finalisé · '+invoice.number}).waitFor();await ready();
     const region=page.getByRole('region',{name:'Encaissements'}),add=region.getByRole('button',{name:'Ajouter un paiement',exact:true});await checkpoint(v,'payment-open',[['Ajouter un paiement',add]]);await click(add);
     await entry('Montant du paiement','1200');await checkpoint(v,'payment-form',[['Montant',page.getByLabel('Montant du paiement',{exact:true})],['Date',page.getByLabel('Date du paiement',{exact:true})],['Enregistrer',btn('Enregistrer le paiement')]]);
     if(wider){
      const beforeError=await raw();await entry('Montant du paiement','3601');await click(btn('Enregistrer le paiement'));
      const error=page.getByRole('status').filter({hasText:'Paiement supérieur au reste dû'});
      await error.waitFor();assert.ok(await error.isVisible());assert.deepEqual(await raw(),beforeError);
      await checkpoint(v,'payment-error',[['Montant',page.getByLabel('Montant du paiement',{exact:true})],['Enregistrer',btn('Enregistrer le paiement')]]);
      await entry('Montant du paiement','1200');
     }
     await click(btn('Enregistrer le paiement'));await page.getByText('Paiement enregistré',{exact:true}).waitFor();await ready();const paid=(await db()).documents.find(d=>d.id===invoice.id);assert.deepEqual(paid.payments.map(p=>p.amount),[1200]);assert.ok(clean(await region.innerText()).includes('2 400,00'));await checkpoint(v,'payment-result',[['Ajouter un paiement',add]]);
     await restart();
     // At 900px the desktop launcher replaces its hidden bottom nav with the workspace sidebar.
     const documents=v.width>=900
      ?page.getByRole('complementary',{name:'Espace de travail',exact:true}).getByRole('button',{name:'Documents commerciaux',exact:true})
      :page.getByRole('navigation',{name:'Navigation principale',exact:true}).getByRole('button',{name:'Documents',exact:true});
     if(wider)await checkpoint(v,'documents-navigation',[['Documents',documents]]);
     await click(documents);await headRx('Historique').waitFor();
     await entry('Rechercher un document',invoice.number);const result=page.locator('.history-row').filter({hasText:invoice.number});await result.waitFor();assert.equal(await page.locator('.history-row').count(),1);await checkpoint(v,'search',[['Recherche',page.getByLabel('Rechercher un document',{exact:true})],['Résultat exact',result]]);await click(result);await headRx('Facture · '+invoice.number).waitFor();assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
     await restart();const beforeSimulation=await raw();await click(page.locator('[data-os-module="smart-calculator"]'));await headRx('Smart Calculator').waitFor();await headRx('Choisir un modèle').waitFor();
     // Smart Calculator uses a separate breakpoint: its library is inline through 900px.
     const example=v.width>900?page.locator('.sc-library').getByRole('button',{name:'Import et distribution',exact:true}):page.locator('.sc-mobile-library').getByRole('button',{name:'Ouvrir l’exemple Import et distribution',exact:true});
     if(wider)await checkpoint(v,'simulation-library',[['Exemple Import',example]]);
     await click(example);await headRx('Données du scénario').waitFor();await entry('Prix central HT / kg','250');await checkpoint(v,'simulation-input',[['Prix',page.getByLabel('Prix central HT / kg',{exact:true})],['Revoir',btn('Revoir les hypothèses')]]);await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();
     const ack=page.locator('.sc-check input[type=checkbox]');await checkpoint(v,'simulation-review',[['Confirmation',ack]]);actions++;await ack.check();await checkpoint(v,'simulation-calculate',[['Calculer',btn('Calculer et comparer')]]);await click(btn('Calculer et comparer'));await headRx('Résultats simulés').waitFor();const profit=page.locator(wider?'[data-sc-profit]:visible':'.sc-mobile-results [data-sc-profit]');await profit.waitFor({state:'visible'});assert.equal(clean(await profit.innerText()),'560,00 MAD');await checkpoint(v,'simulation-result',[['Modifier',btn('Modifier et recalculer')],['Vérifier',btn('Vérifier le calcul')]]);assert.deepEqual(await raw(),beforeSimulation);
     journeys.push({width:v.width,height:v.height,quoteTTC:3600,invoiceTTC:3600,paid:1200,remaining:2400,exactSearch:true,simulationProfit:560,simulationNoWrite:true,...(wider?{overpaymentRefusedWithoutWrite:true}:{})});
    }
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;row.viewportProofs=proofs;row.observed={journeys,horizontalOverflow:false,essentialControlsReachable:true};
    await page.setViewportSize(evidence.viewport);
   }else if(id==='PES-06.06'){
    await newInvoice();await headRx('Facture · Brouillon').waitFor();
    const before=await raw(),client=page.getByLabel('Client',{exact:true}),object=page.getByRole('textbox',{name:'Objet',exact:true}),designation=page.getByRole('textbox',{name:'Désignation 1',exact:true}),quantity=page.getByLabel('Quantité',{exact:true}),price=page.getByLabel('Prix HT',{exact:true}),submit=btn('Finaliser');
    const focusProof=[],tabTo=async(target,name)=>{
     await target.waitFor({state:'visible'});assert.equal(await target.count(),1);
     for(let n=0;n<160;n++){
      if(await target.evaluate(el=>el===document.activeElement)){
       const proof=await target.evaluate(el=>{const c=getComputedStyle(el),r=el.getBoundingClientRect();return {outlineStyle:c.outlineStyle,outlineWidth:parseFloat(c.outlineWidth),outlineColor:c.outlineColor,focusVisible:el.matches(':focus-visible'),width:r.width,height:r.height}});
       assert.ok(proof.outlineStyle!=='none'&&proof.outlineWidth>=2&&proof.outlineColor!=='rgba(0, 0, 0, 0)'&&proof.width>0&&proof.height>0,'Visible focus '+name+': '+JSON.stringify(proof));focusProof.push({name,...proof});return;
      }
      actions++;await page.keyboard.press('Tab');
     }
     throw Error('Keyboard target unreachable: '+name);
    };
    const key=async k=>{actions++;await page.keyboard.press(k);};
    const replaceText=async v=>{await key('ControlOrMeta+a');await key('Backspace');if(v){actions++;await page.keyboard.insertText(v);}};
    const unchanged=async(expectedObject,expectedQuantity)=>{assert.equal(await client.inputValue(),'CLIENT FICTIF PES');assert.equal(await object.innerText(),expectedObject);assert.equal(await designation.innerText(),'Article A fictif');assert.equal(await quantity.inputValue(),expectedQuantity);assert.equal(await price.inputValue(),'150');assert.deepEqual(await raw(),before);};
    // Start from a known field; every subsequent focus transition uses the keyboard.
    await client.focus();actions=0;start=performance.now();await tabTo(object,'Objet');await replaceText('');await tabTo(quantity,'Quantité');assert.equal(await quantity.inputValue(),'20');
    const refuse=async expected=>{await tabTo(submit,'Finaliser');page.once('dialog',d=>{assert.match(d.message(),/Finaliser ce document/);actions++;return d.accept()});await key('Enter');const notice=page.getByRole('status').filter({hasText:expected});await notice.waitFor();assert.ok(await notice.isVisible());await headRx('Facture · Brouillon').waitFor();};
    await refuse('Objet obligatoire');await unchanged('','20');
    const errorFile=id+'-r'+repeat+'-object-error.png',errorBytes=await page.screenshot({path:join(out,errorFile),fullPage:true,animations:'disabled'});row.objectErrorProof={file:errorFile,sha256:sha(errorBytes)};
    await tabTo(object,'Objet');await replaceText('Objet corrigé PES R38');await tabTo(quantity,'Quantité');await replaceText('0');await tabTo(price,'Prix HT');assert.equal(await quantity.inputValue(),'0');
    await refuse('Article 1 invalide');await unchanged('Objet corrigé PES R38','0');
    const invalidFile=id+'-r'+repeat+'-quantity-error.png',invalidBytes=await page.screenshot({path:join(out,invalidFile),fullPage:true,animations:'disabled'});row.quantityErrorProof={file:invalidFile,sha256:sha(invalidBytes)};
    await tabTo(quantity,'Quantité');await replaceText('20');await tabTo(price,'Prix HT');await unchanged('Objet corrigé PES R38','20');
    await tabTo(submit,'Finaliser');page.once('dialog',d=>{assert.match(d.message(),/Finaliser ce document/);actions++;return d.accept()});await key('Enter');await page.getByRole('heading',{name:/^Facture · F-/}).waitFor();const invoice=newRecord(await db());assert.equal(invoice.status,'FINALIZED');assert.equal(invoice.object,'Objet corrigé PES R38');assert.deepEqual(invoice.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate]),[[20,150,20]]);assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;row.focusProof=focusProof;
    row.observed={keyboardTraversal:true,visibleFocus:true,accessibleLabels:true,missingObjectRefused:true,invalidQuantityRefused:true,inputsPreserved:true,noWriteOnRefusal:true,finalizedAfterCorrection:true,ttc:3600};
   }else if(id==='PES-07.06'){
    const expected=parseDocumentVersionBackup(volumeData.wire.core.archive.base).base,stored=await memoryState();
    assert.deepEqual([stored.documents.length,stored.clients.length,stored.catalog.length],[10000,5000,5000]);assert.deepEqual(stored.documents,expected.documents);assert.deepEqual(stored.clients,expected.clients);assert.deepEqual(stored.catalog,expected.catalog);
    const target=stored.documents.find(d=>d.id===volumeData.id);assert.ok(target);assert.equal(target.number,volumeData.number);assert.equal(target.status,'FINALIZED');
    // Create a genuine archived PDF of an existing synthetic invoice, not fabricated PDF bytes.
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();await entry('Rechercher un document',target.number);
    const hit=page.locator('.history-row').filter({hasText:target.number});await hit.waitFor();assert.equal(await hit.count(),1);await click(hit);await headRx('Facture · '+target.number).waitFor();// Setup retains a real input and a valid archived PDF. It has a separate deadline
    // and is not part of the unchanged 120s export-to-restored-home target.
    const setupStarted=performance.now(),pdfButton=btn('PDF / Partager');
    actions++;await pdfButton.click({timeout:90000});
    await headRx('PDF · V1').waitFor({timeout:90000});
    await page.locator('canvas[data-ready="true"]').waitFor({timeout:90000});
    await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor({timeout:90000});
    row.pdfSetupSeconds=Number(((performance.now()-setupStarted)/1000).toFixed(3));
    const archiveDownload=page.waitForEvent('download');await page.getByRole('link',{name:'Télécharger PDF',exact:true}).click();const pdf=await archiveDownload,pdfFile=id+'-r'+repeat+'.pdf';await pdf.saveAs(join(out,pdfFile));const pdfBytes=await readFile(join(out,pdfFile)),pdfSha=sha(pdfBytes);assert.equal(pdfBytes.subarray(0,5).toString(),'%PDF-');row.pdf={file:pdfFile,sha256:pdfSha};
    await page.reload();await home.waitFor();await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
    assert.deepEqual(await db(),baseline);const original=await raw();assert.equal(original.version,17);
    const archiveStats=async p=>p.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{const rows=await new Promise((ok,bad)=>{const t=d.transaction('pdfArchives','readonly'),s=t.objectStore('pdfArchives'),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok(v.result.map((x,i)=>({key:k.result[i],...x})));t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)});return await Promise.all(rows.map(async({bytes,...x})=>({...x,size:bytes.byteLength,actualSha:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')})));}finally{d.close()}});
    const archives=await archiveStats(page),archiveBytes=archives.reduce((sum,a)=>sum+a.size,0);assert.ok(archives.length>0&&archiveBytes>0&&archiveBytes<=20*1024*1024);assert.ok(archives.every(a=>a.sha===a.actualSha&&a.id===a.key));const targetArchive=archives.find(a=>a.key===archiveId(target.id,1));assert.equal(targetArchive?.sha,pdfSha);
    actions=0;start=performance.now();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}));await click(page.getByText('Sauvegardes et restauration',{exact:true}));await headRx('Sauvegarde locale').waitFor();
    await entry('Nouvelle phrase secrète',phrase);await entry('Confirmer la phrase secrète',phrase);const dl=page.waitForEvent('download',{timeout:120000});await click(btn('Créer la sauvegarde chiffrée V16'));const downloaded=await dl;assert.equal(downloaded.suggestedFilename(),'FACTEA-V16.factea');await page.getByText('Copie V16 chiffrée et vérifiée.',{exact:true}).waitFor({timeout:120000});
    const bytes=await readFile(await downloaded.path());
    const fresh=await browser.newContext({viewport:evidence.viewport,acceptDownloads:true});
    await fresh.route('**/*',r=>{const u=r.request().url();return u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:')?r.continue():(row.external.push(new URL(u).origin),r.abort());});
    try{
     const p2=await fresh.newPage();p2.setDefaultTimeout(120000);p2.on('pageerror',e=>row.errors.push(e.message));p2.on('crash',()=>row.errors.push('browser crash'));
     await p2.goto(origin);await p2.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();actions++;
     await p2.getByLabel('Choisir une copie V16').setInputFiles({name:'pes-export-volume.factea',mimeType:'application/octet-stream',buffer:bytes});actions++;
     await p2.getByLabel('Phrase secrète de la copie').fill(phrase);actions++;await p2.getByRole('button',{name:'Vérifier la copie V16',exact:true}).click();actions++;await p2.getByText(/Copie V16 authentifiée :/).waitFor();
     await p2.getByRole('checkbox').check();actions++;await p2.getByLabel('Phrase secrète de la copie').fill(phrase);actions++;await p2.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();actions++;
     await p2.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await p2.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
     row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
     // Verification outside the cycle timer, but required for PASS.
     assert.deepEqual(await raw(p2),original);assert.deepEqual(await archiveStats(p2),archives);
     await p2.reload();await p2.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await p2.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));assert.deepEqual(await raw(p2),original);assert.deepEqual(await archiveStats(p2),archives);
     const file=id+'-r'+repeat+'-restored.png',proof=await p2.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});row.extraProof={file,sha256:sha(proof)};
    }finally{await fresh.close();}
    const {decryptOsBackup}=await import('../../src/data/encryptedBackup.ts');const exported=await decryptOsBackup(bytes,phrase),exportedBase=parseDocumentVersionBackup(exported.core.archive.base).base,exportedArchives=await parseArchiveBackup(exported.core.archive);
    assert.deepEqual(exportedBase.documents,expected.documents);assert.deepEqual(exportedBase.clients,expected.clients);assert.deepEqual(exportedBase.catalog,expected.catalog);
    assert.equal(exportedArchives.archives.length,archives.length);assert.equal(exportedArchives.archives.reduce((sum,a)=>sum+a.bytes.byteLength,0),archiveBytes);for(const a of exportedArchives.archives){assert.equal(sha(a.bytes),archives.find(x=>x.id===a.id)?.sha);}
    assert.deepEqual(await raw(),original);assert.deepEqual(await archiveStats(page),archives);
    row.observed={documentCount:10000,clientCount:5000,articleCount:5000,archiveCount:archives.length,archiveBytes,exportBytes:bytes.length,exportSha256:sha(bytes),storeCount:Object.keys(original.hashes).length,allStoreHashesExact:true,archiveBytesVerified:true,sourceUnchanged:true,freshProfileRestored:true,reloadExact:true,exportDecodedExact:true,measurement:'export-to-restored-interactive-home'};
   }else if(id==='PES-07.03'){
    const expected=parseDocumentVersionBackup(volumeData.wire.core.archive.base).base,stored=await memoryState();
    assert.deepEqual([stored.documents.length,stored.clients.length,stored.catalog.length],[10000,5000,5000]);
    assert.deepEqual(stored.documents,expected.documents);assert.deepEqual(stored.clients,expected.clients);assert.deepEqual(stored.catalog,expected.catalog);
    const target=stored.documents.find(d=>d.id===volumeData.id);assert.ok(target);assert.equal(target.number,volumeData.number);assert.equal(target.status,'FINALIZED');
    const before=await raw();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();
    const query=page.getByLabel('Rechercher un document',{exact:true});await query.waitFor();assert.equal(await query.inputValue(),'');
    // Complete navigation and initial render before measuring the specified query-to-result interval.
    await page.locator('.history-row').first().waitFor();assert.ok((await page.locator('.directory-heading p').innerText()).includes('sur 10000'));
    const result=page.locator('.history-row').filter({hasText:target.number});
    actions=0;start=performance.now();await entry('Rechercher un document',target.number);
    await result.waitFor({state:'visible'});
    assert.equal(await page.locator('.history-row').count(),1);assert.equal(await result.count(),1);
    assert.ok((await result.locator('small').first().innerText()).startsWith(target.number+' · '));
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    await click(result);await headRx('Facture · '+target.number).waitFor();assert.match(clean(await page.locator('.sticky-total').innerText()),/360,00/);
    assert.deepEqual(await raw(),before);
    row.observed={documentCount:10000,clientCount:5000,articleCount:5000,restoredFixtureExact:true,exactNumber:target.number,oneResult:true,correctInvoiceOpened:true,ttc:360,allStoreHashesUnchanged:true,measurement:'query-to-exact-visible-result'};
   }else if(id==='PES-08.05'){
    await newInvoice();await final();const finalized=await db(),invoice=newRecord(finalized);assert.equal(invoice.status,'FINALIZED');
    await page.getByRole('status').filter({hasText:'Finalisé · '+invoice.number}).waitFor();
    const ready=()=>page.waitForFunction(()=>{const b=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='PDF / Partager');return b.length===1&&!b[0].disabled});
    await ready();
    const snapshot=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{const state=await new Promise((ok,bad)=>{const t=d.transaction(['settings','pdfArchives'],'readonly'),s=t.objectStore('settings'),a=t.objectStore('pdfArchives'),sk=s.getAllKeys(),sv=s.getAll(),ak=a.getAllKeys(),av=a.getAll();t.oncomplete=()=>ok({settings:Object.fromEntries(sk.result.map((k,i)=>[k,sv.result[i]])),archives:av.result.map((v,i)=>({key:ak.result[i],...v}))});t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)});const archives=await Promise.all(state.archives.map(async({bytes,...meta})=>({...meta,bytesSha:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')})));return {settings:state.settings,archives};}finally{d.close()}});
    const versionKey='document-versions-v1',id1=archiveId(invoice.id,1),id2=archiveId(invoice.id,2);
    const initial=await snapshot();assert.ok(initial.archives.every(a=>a.key!==id1&&a.key!==id2));
    const entries=s=>s.settings[versionKey].native.find(c=>c.documentId===invoice.id).entries;
    assert.equal(entries(initial).length,1);assert.equal(entries(initial)[0].kind,'ORIGINAL');assert.deepEqual(entries(initial)[0].document,invoice);
    const file=id+'-r'+repeat+'.pdf',v2file=id+'-r'+repeat+'-v2.pdf',reopened=id+'-r'+repeat+'-reopened.pdf';
    const waitPdf=async v=>{await headRx('PDF · V'+v).waitFor();await page.locator('canvas[data-ready="true"]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();};
    const download=async name=>{const pending=page.waitForEvent('download');await click(page.getByRole('link',{name:'Télécharger PDF',exact:true}));await(await pending).saveAs(join(out,name));const bytes=await readFile(join(out,name));assert.equal(bytes.subarray(0,5).toString(),'%PDF-');return bytes;};
    const checkArchive=(s,key,hash)=>{const matches=s.archives.filter(a=>a.key===key);assert.equal(matches.length,1);const a=matches[0];assert.equal(a.id,key);assert.equal(a.sha,hash);assert.equal(a.bytesSha,hash);assert.match(a.snapshotSha,/^[a-f0-9]{64}$/);return a;};
    actions=0;start=performance.now();
    await click(btn('PDF / Partager'));await waitPdf(1);const originalBytes=await download(file),originalSha=sha(originalBytes);
    const originalPdf=clean(execFileSync('pdftotext',['-layout',join(out,file),'-'],{encoding:'utf8'}));assert.ok(originalPdf.includes(invoice.number)&&originalPdf.includes(moneyFmt(3600)));
    const frozen=await snapshot(),originalArchive=checkArchive(frozen,id1,originalSha);assert.deepEqual(frozen.archives.filter(a=>a.key!==id1),initial.archives);assert.deepEqual(entries(frozen),entries(initial));assert.deepEqual(await db(),finalized);
    const originalRaw=await raw();
    await click(btn('Retour aux versions'));await headRx('Versions du document').waitFor();await click(btn('Modifier depuis V1'));await headRx('Modifier le document').waitFor();
    await entry('Prix HT 1','160');await entry('Motif','Rectification fictive PES R35');await page.getByText('Proposition de rectification : aucune modification comptable ni activation de la facture originale.',{exact:true}).waitFor();
    await click(btn('Enregistrer V2'));await headRx('Versions du document').waitFor();await page.getByText('V2 · Proposition de rectification',{exact:true}).waitFor();
    const saved=await snapshot(),history=entries(saved);assert.equal(history.length,2);assert.deepEqual(history[0],entries(frozen)[0]);const v2=history[1];assert.equal(v2.version,2);assert.equal(v2.parent,1);assert.equal(v2.kind,'RECTIFICATION_PROPOSAL');assert.equal(v2.reason,'Rectification fictive PES R35');assert.equal(v2.document.lines[0].unitPriceHT,160);assert.equal(v2.document.number,invoice.number);assert.deepEqual(v2.document.payments,invoice.payments);
    assert.deepEqual(saved.archives,frozen.archives);assert.deepEqual(await db(),finalized);
    const oldRegistry=frozen.settings[versionKey],newRegistry=saved.settings[versionKey];assert.deepEqual(newRegistry.native.filter(c=>c.documentId!==invoice.id),oldRegistry.native.filter(c=>c.documentId!==invoice.id));assert.deepEqual(newRegistry.continuations,oldRegistry.continuations);
    await click(btn('PDF V2'));await waitPdf(2);await page.getByText('Proposition de rectification : non émise, ne remplace pas la facture originale.',{exact:true}).waitFor();
    const proposedBytes=await download(v2file),proposedSha=sha(proposedBytes);assert.notEqual(proposedSha,originalSha);const proposalPdf=clean(execFileSync('pdftotext',['-layout',join(out,v2file),'-'],{encoding:'utf8'}));assert.ok(proposalPdf.includes(moneyFmt(3840)));
    const archived=await snapshot();checkArchive(archived,id2,proposedSha);assert.deepEqual(checkArchive(archived,id1,originalSha),originalArchive);assert.deepEqual(archived.archives.filter(a=>a.key!==id2),frozen.archives);assert.deepEqual(entries(archived),history);assert.deepEqual(await db(),finalized);
    await click(btn('Retour aux versions'));await headRx('Versions du document').waitFor();await click(page.locator('.unified-document-editor .page-heading').getByRole('button',{name:'Retour',exact:true}));await headRx('Facture · '+invoice.number).waitFor();assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
    const archivedRaw=await raw();for(const store of Object.keys(originalRaw.hashes))if(!['settings','pdfArchives'].includes(store))assert.equal(archivedRaw.hashes[store],originalRaw.hashes[store],store);
    await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();await entry('Rechercher un document',invoice.number);
    const hit=page.locator('.history-row').filter({hasText:invoice.number});await hit.waitFor();assert.equal(await hit.count(),1);await click(hit);await headRx('Facture · '+invoice.number).waitFor();await click(btn('Versions'));await headRx('Versions du document').waitFor();
    await page.getByText('V2 · Proposition de rectification',{exact:true}).waitFor();await page.getByText('V1 · Original',{exact:true}).waitFor();
    await click(btn('PDF V1'));await waitPdf(1);assert.deepEqual(await download(reopened),originalBytes);
    assert.deepEqual(await snapshot(),archived);assert.deepEqual(await raw(),archivedRaw);assert.deepEqual(await db(),finalized);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.pdf={file,sha256:originalSha};row.versionPdf={file:v2file,sha256:proposedSha};row.reopenedPdf={file:reopened,sha256:originalSha};
    row.observed={originalTTC:3600,proposalTTC:3840,versionCount:2,parent:1,kind:'RECTIFICATION_PROPOSAL',originalDocumentExact:true,originalSnapshotExact:true,originalArchiveExact:true,otherArchivesExact:true,proposalArchived:true,originalDownloadExactAfterReload:true,countersAndOtherStoresUnchanged:true};
   }else if(id==='PES-04.05'){
    const title='PES R33 dossier fictif',customer='PES R33 client fictif',object='PES R33 vente dossier',linkedLabel='PES R33 dépense affectée',otherLabel='PES R33 dépense non affectée';
    const settings=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{return await new Promise((ok,bad)=>{const t=d.transaction('settings','readonly'),s=t.objectStore('settings'),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok(Object.fromEntries(k.result.map((x,i)=>[x,v.result[i]])));t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)})}finally{d.close()}});
    const projectKey='r19-projects-v1',costKey='r20-costs-v1',ledgerKey='r14-expense-ledger-v1';
    const ledger=async()=>(await settings())[ledgerKey]??{expenses:[]};
    const beforeMemory=await memoryState();assert.ok(beforeMemory.clients.every(c=>norm(c.company||c.name)!==norm(customer)));
    assert.ok((await ledger()).expenses.every(e=>![linkedLabel,otherLabel].includes(e.label)));
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Facture',exact:true}));await headRx('Facture · Brouillon').waitFor();
    await entry('Client',customer);await entry('Objet',object);await entry('Désignation 1','PES R33 prestation fictive');await entry('Quantité','10');await entry('Prix HT','500');await final();
    const invoice=newRecord(await db());assert.equal(invoice.status,'FINALIZED');assert.ok(invoice.clientId);assert.deepEqual(invoice.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate]),[[10,500,20]]);assert.equal(invoice.globalDiscountPercent,0);assert.deepEqual(invoice.payments,[]);
    assert.match(clean(await page.locator('.sticky-total').innerText()),/6 000,00/);await page.getByRole('status').filter({hasText:'Finalisé · '+invoice.number}).waitFor();
    await page.waitForFunction(()=>{const a=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='PDF / Partager');return a.length===1&&!a[0].disabled});
    await click(page.locator('.view-editor .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();
    assert.equal((await memoryState()).clients.find(c=>c.id===invoice.clientId)?.name,customer);
    // Activate only the modules needed by this isolated profile via their real controls.
    await click(page.locator('.os-quick').getByRole('button',{name:'Gérer mes modules',exact:true}));await headRx('Mes modules').waitFor();
    for(const [name,notice] of [['Dossiers','Dossiers activé.'],['Rentabilité','Rentabilité activée.'],['Dépenses','Dépenses activé.']]){
     const sw=page.getByRole('switch',{name,exact:true});await sw.waitFor();if(await sw.getAttribute('aria-checked')==='false'){await click(sw);await page.getByText(notice,{exact:true}).waitFor();}assert.equal(await sw.getAttribute('aria-checked'),'true');
    }
    await click(page.locator('.r18-manager .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();
    await click(page.locator('[data-os-module="expenses"]'));await headRx('Dépenses & fournisseurs').waitFor();
    for(const [label,ht,ttc] of [[linkedLabel,'3500','4200'],[otherLabel,'700','840']]){
     await click(btn('＋ Nouvelle dépense'));await entry('Libellé de la dépense',label);await entry('Référence (facultative)',label);await entry('Montant TTC (MAD)',ttc);await entry('Montant HT (MAD, facultatif)',ht);await click(btn('Enregistrer la dépense'));await page.getByText('Dépense enregistrée.',{exact:true}).waitFor();
    }
    const expenses=await ledger(),linked=expenses.expenses.find(e=>e.label===linkedLabel),unlinked=expenses.expenses.find(e=>e.label===otherLabel);
    assert.ok(linked&&unlinked);assert.deepEqual([linked.htCents,linked.totalCents,unlinked.htCents,unlinked.totalCents],[350000,420000,70000,84000]);assert.equal(linked.status,'RECORDED');assert.equal(unlinked.status,'RECORDED');assert.deepEqual(linked.payments,[]);assert.deepEqual(unlinked.payments,[]);
    await click(page.locator('.expense-workspace .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();
    const before=await raw(),beforeSettings=await settings(),docsBefore=await db();assert.ok(beforeSettings[projectKey]?.enabled&&beforeSettings[costKey]?.enabled);
    actions=0;start=performance.now();
    await click(page.locator('[data-os-module="projects"]'));await headRx('Dossiers et projets').waitFor();await click(btn('＋ Nouveau dossier'));await headRx('Nouveau dossier').waitFor();
    const clientSelector=page.locator('.r19-project-panel select');await clientSelector.waitFor();assert.equal(await clientSelector.count(),1);actions++;await clientSelector.selectOption(invoice.clientId);
    await entry('Nom du dossier',title);await click(btn('Créer le dossier'));await headRx(title).waitFor();await page.getByText('Dossier créé.',{exact:true}).waitFor();
    const project=(await settings())[projectKey].state.projects.find(p=>p.title===title);assert.ok(project);assert.equal(project.clientId,invoice.clientId);
    await click(btn('＋ Rattacher un document'));await headRx('Rattacher un document').waitFor();await entry('Rechercher un document',invoice.number);
    const candidate=page.locator('.r19-candidates .business-choice').filter({hasText:invoice.number});await candidate.waitFor();assert.equal(await candidate.count(),1);assert.equal(await page.locator('.r19-candidates input[type="radio"]').count(),1);actions++;await candidate.locator('input[type="radio"]').check();
    await click(btn('Rattacher le document'));await headRx('Documents associés (1)').waitFor();await page.getByText('Document rattaché.',{exact:true}).waitFor();
    const openProfit=async()=>{await click(btn('Rentabilité du dossier'));await headRx('Rentabilité HT').waitFor();await page.locator('[data-r20-margin]').waitFor();};
    await openProfit();
    const card=page.locator('.r20-profit .treasury-card').filter({has:page.getByRole('heading',{name:title,exact:true})});await card.waitFor();assert.equal(await card.count(),1);
    const metric=async name=>clean(await card.evaluate((el,label)=>{const rows=[...el.querySelectorAll('dt')].filter(dt=>dt.textContent.trim()===label);if(rows.length!==1||rows[0].nextElementSibling?.tagName!=='DD')throw Error('Missing unique metric '+label);return rows[0].nextElementSibling.innerText},name));
    assert.equal(await page.getByLabel('Dossier',{exact:true}).inputValue(),project.id);
    assert.equal(await metric('Chiffre d’affaires HT'),moneyFmt(5000)+' MAD');assert.equal(await metric('Marge confirmée'),'Indisponible');
    const selector=page.getByLabel('Dépense avec HT confirmé',{exact:true});await selector.waitFor();const options=await selector.locator('option').evaluateAll(es=>es.map(e=>e.value));assert.ok(options.includes(linked.id)&&options.includes(unlinked.id));
    actions++;await selector.selectOption(linked.id);await entry('Montant HT à affecter (MAD)','3500');await entry('Justification de l’opération','Achat direct fictif vérifié');await click(btn('Affecter la dépense'));await page.getByText('Enregistré. Historique conservé.',{exact:true}).waitFor();assert.equal(await metric('Coûts confirmés HT'),moneyFmt(3500)+' MAD');assert.equal(await metric('Marge confirmée'),'Indisponible');
    await entry('Justification de l’opération','Tous les coûts directs vérifiés');page.once('dialog',d=>{assert.match(d.message(),/Confirmer que toutes les dépenses directes/);actions++;return d.accept()});await click(btn('Confirmer la complétude des coûts'));await page.getByText('Enregistré. Historique conservé.',{exact:true}).waitFor();
    const checkMetrics=async()=>{assert.equal(await metric('Chiffre d’affaires HT'),moneyFmt(5000)+' MAD');assert.equal(await metric('Coûts confirmés HT'),moneyFmt(3500)+' MAD');assert.equal(await metric('Marge confirmée'),moneyFmt(1500)+' MAD');assert.equal(await metric('Taux sur vente'),'30 %');};
    await checkMetrics();
    const afterSettings=await settings(),p=afterSettings[projectKey],costs=afterSettings[costKey],prior=beforeSettings[costKey];assert.equal(p.state.projects.length,beforeSettings[projectKey].state.projects.length+1);assert.equal(p.state.links.length,beforeSettings[projectKey].state.links.length+1);assert.deepEqual(p.state.links.filter(l=>l.projectId===project.id).map(l=>l.documentId),[invoice.id]);
    assert.deepEqual(costs.allocations.events.slice(0,-1),prior.allocations.events);const evt=costs.allocations.events.at(-1);assert.equal(evt.kind,'ALLOCATE');assert.equal(evt.allocation.expenseId,linked.id);assert.deepEqual(evt.allocation.target,{kind:'PROJECT',id:project.id});assert.equal(evt.allocation.amountCents,350000);
    assert.deepEqual(costs.history,prior.history);assert.deepEqual((costs.reviews??[]).slice(0,-1),prior.reviews??[]);assert.deepEqual(costs.reviews.at(-1).target,{kind:'PROJECT',id:project.id});
    for(const k of Object.keys(beforeSettings))if(![projectKey,costKey].includes(k))assert.deepEqual(afterSettings[k],beforeSettings[k],k);
    const after=await raw();for(const k of Object.keys(before.hashes))if(k!=='settings')assert.equal(after.hashes[k],before.hashes[k],k);assert.deepEqual(await db(),docsBefore);
    await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();await click(page.locator('[data-os-module="projects"]'));await headRx('Dossiers et projets').waitFor();
    const savedProject=page.locator('.r19-project-row').filter({hasText:title});await savedProject.waitFor();assert.equal(await savedProject.count(),1);await click(savedProject);await headRx(title).waitFor();await headRx('Documents associés (1)').waitFor();await openProfit();await checkMetrics();assert.deepEqual(await raw(),after);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={revenueHTCents:500000,invoiceTTCCents:600000,costHTCents:350000,linkedExpenseTTCCents:420000,unlinkedHTCents:70000,marginCents:150000,rateBps:3000,oneProject:true,oneInvoiceLink:true,oneAllocation:true,explicitCompleteness:true,otherDataUnchanged:true,reloadExact:true};
   }else if(id==='PES-04.06'){
    const title='PES R30 contrat mensuel fictif',object='Prestation mensuelle fictive PES',designation='Maintenance mensuelle PES';
    const readContracts=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{return await new Promise((ok,bad)=>{const t=d.transaction(['settings','clients','documents'],'readonly'),s=t.objectStore('settings'),a=s.get('r22-contracts-v1'),b=t.objectStore('clients').getAll(),c=t.objectStore('documents').getAll(),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok({registry:a.result??{version:1,revision:0,events:[]},clients:b.result,documents:c.result,otherSettings:k.result.map((key,i)=>[key,v.result[i]]).filter(([key])=>key!=='r22-contracts-v1')});t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)})}finally{d.close()}});
    const initial=await readContracts(),priorContracts=readContractRegistry(initial.registry,initial);assert.ok(priorContracts.contracts.every(x=>x.timeline.every(t=>t.terms.title!==title)));
    const client=initial.clients.find(c=>(c.company||c.name).trim());assert.ok(client,'fixture contains valid client');
    const openContracts=async()=>{await click(page.locator('.os-quick').getByRole('button',{name:'Gérer mes modules',exact:true}));await headRx('Mes modules').waitFor();const toggle=page.getByRole('switch',{name:'Contrats',exact:true});await toggle.waitFor();if(await toggle.getAttribute('aria-checked')==='false'){await click(toggle);await page.getByText('Contrats activés.',{exact:true}).waitFor();}assert.equal(await toggle.getAttribute('aria-checked'),'true');await click(btn('Ouvrir les contrats'));await headRx('Contrats et échéances').waitFor();};
    await openContracts();const enabled=await readContracts();assert.equal(readContractRegistry(enabled.registry,enabled).enabled,true);
    assert.deepEqual(enabled.documents,initial.documents);assert.deepEqual(enabled.clients,initial.clients);
    const before=await raw();actions=0;start=performance.now();
    await click(btn('Nouveau contrat'));await headRx('Nouveau contrat').waitFor();
    actions++;await page.getByLabel('Client',{exact:true}).selectOption(client.id);
    const frequency=page.locator('.r22-contracts select').filter({has:page.locator('option[value="MONTHLY"]')});assert.equal(await frequency.inputValue(),'MONTHLY');
    const day=await page.getByLabel('Première échéance',{exact:true}).inputValue();assert.match(day,/^\d{4}-\d{2}-\d{2}$/);
    await entry('Nom du contrat',title);await entry('Objet de la facture',object);await entry('Désignation',designation);await entry('Prix unitaire HT','1000');await entry('TVA %','20');
    await click(btn('Enregistrer le contrat'));await headRx(title).waitFor();await page.getByText('Contrat enregistré.',{exact:true}).waitFor();
    const created=await readContracts(),state=readContractRegistry(created.registry,created);const contract=state.contracts.find(c=>c.timeline[0].terms.title===title);
    assert.ok(contract);assert.equal(state.contracts.length,priorContracts.contracts.length+1);assert.equal(created.registry.revision,enabled.registry.revision+1);
    assert.equal(contract.clientId,client.id);assert.equal(contract.schedule.frequency,'MONTHLY');assert.equal(contract.schedule.startDate,day);
    const terms=contract.timeline[0].terms;assert.equal(terms.object,object);assert.deepEqual(terms.lines.map(l=>[l.designation,l.unit,l.quantity,l.unitPriceHT,l.vatRate,l.discountPercent]),[[designation,'Mois',1,1000,20,0]]);
    assert.deepEqual(created.documents,enabled.documents);
    const dueRow=page.locator('.r22-occurrence').filter({has:page.getByText(day,{exact:true})});await dueRow.waitFor();assert.equal(await dueRow.count(),1);
    const prepare=dueRow.getByRole('button',{name:'Préparer le brouillon',exact:true});await prepare.waitFor();assert.equal(await prepare.count(),1);
    page.once('dialog',d=>{assert.match(d.message(),/Préparer un brouillon, sans émettre de facture/);actions++;return d.accept()});await click(prepare);await page.getByText('Brouillon préparé.',{exact:true}).waitFor();
    const prepared=await readContracts(),p=readContractRegistry(prepared.registry,prepared),key=occurrenceKey(contract.id,day),handled=p.handled.filter(o=>o.key===key);
    assert.equal(handled.length,1);assert.equal(handled[0].status,'PREPARED');assert.equal(handled[0].contractId,contract.id);assert.equal(handled[0].scheduledDate,day);
    assert.equal(prepared.registry.revision,created.registry.revision+1);assert.deepEqual(prepared.registry.events.slice(0,-1),created.registry.events);
    const draft=newRecord(await db());assert.equal(draft.id,handled[0].documentId);assert.equal(draft.type,'FACTURE');assert.equal(draft.status,'DRAFT');assert.equal(draft.number,'');assert.equal(draft.clientId,client.id);assert.equal(draft.object,object);
    assert.deepEqual(draft.lines.map(l=>[l.designation,l.unit,l.quantity,l.unitPriceHT,l.vatRate,l.discountPercent]),[[designation,'Mois',1,1000,20,0]]);
    assert.deepEqual(draft.payments,[]);assert.equal(draft.paidAt,'');assert.deepEqual((await db()).counters,baseline.counters);assert.deepEqual(prepared.clients,enabled.clients);assert.deepEqual(prepared.otherSettings,enabled.otherSettings);
    assert.equal(await prepare.count(),0);await dueRow.getByRole('button',{name:'Ouvrir le brouillon',exact:true}).waitFor();
    const persisted=await raw();for(const k of Object.keys(before.hashes))if(!['settings','documents'].includes(k))assert.equal(persisted.hashes[k],before.hashes[k],k);
    await page.reload();await home.waitFor();await openContracts();
    const contractButton=page.locator('.r22-contracts button').filter({has:page.getByText(title,{exact:true})});await contractButton.waitFor();assert.equal(await contractButton.count(),1);await click(contractButton);await headRx(title).waitFor();
    await dueRow.getByRole('button',{name:'Ouvrir le brouillon',exact:true}).waitFor();assert.equal(await prepare.count(),0);
    const replay=await readContracts();assert.deepEqual(replay,prepared);
    const copy=structuredClone(replay);
    assert.throws(()=>prepareContractDraft(replay.registry,replay.clients,replay.documents,p.handled.map(o=>o.key),{contractId:contract.id,scheduledDate:day,confirmed:true},new Date(day+'T12:00:00')),/Échéance déjà traitée/);
    assert.deepEqual(replay,copy);assert.deepEqual(await raw(),persisted);
    await click(dueRow.getByRole('button',{name:'Ouvrir le brouillon',exact:true}));await headRx('Facture · Brouillon').waitFor();assert.match(clean(await page.locator('.sticky-total').innerText()),/1 200,00/);
    assert.deepEqual(await db(),{documents:prepared.documents,counters:baseline.counters});assert.deepEqual(await raw(),persisted);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={monthly:true,ht:1000,ttc:1200,oneContract:true,oneOccurrence:true,oneDraft:true,noNumber:true,noPayment:true,duplicateUnavailableAfterReload:true,duplicatePlannerRefused:true,historyExact:true,otherStoresUnchanged:true};
   }else if(id==='PES-07.04'){
    const doc=baseline.documents.find(d=>d.id===pdfVolume.id);assert.ok(doc);assert.equal(doc.number,pdfVolume.number);assert.equal(doc.status,'FINALIZED');assert.equal(doc.lines.length,100);
    assert.deepEqual(doc.lines,pdfVolume.lines);
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();await entry('Rechercher un document',doc.number);
    const result=page.locator('.history-row').filter({hasText:doc.number});await result.waitFor();assert.equal(await page.locator('.history-row').count(),1);await click(result);await headRx('Facture · '+doc.number).waitFor();
    assert.match(clean(await page.locator('.sticky-total').innerText()),/36 000,00/);
    const expectedArchiveId=archiveId(doc.id,1);
    const readArchives=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{const rows=await new Promise((ok,bad)=>{const t=d.transaction('pdfArchives','readonly'),s=t.objectStore('pdfArchives'),k=s.getAllKeys(),q=s.getAll();t.oncomplete=()=>ok(q.result.map((v,i)=>({key:k.result[i],...v})));t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)});return await Promise.all(rows.map(async ({bytes,...meta})=>({...meta,bytesSha:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')})))}finally{d.close()}});
    const beforeArchives=await readArchives();assert.ok(beforeArchives.every(x=>x.id!==expectedArchiveId),'fixture must not contain target archive');
    const before=await raw();actions=0;start=performance.now();
    await click(btn('PDF / Partager'));await headRx('PDF · V1').waitFor();await page.locator('canvas[data-ready="true"]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
    const nav=page.locator('.pdf-page-nav span');const pagesText=await nav.innerText();const pages=Number(pagesText.match(/^Page 1 \/ (\d+)$/)?.[1]);assert.ok(Number.isInteger(pages)&&pages>1);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    const download=page.waitForEvent('download');await page.getByRole('link',{name:'Télécharger PDF',exact:true}).click();const pdf=await download,file=id+'-r'+repeat+'.pdf';await pdf.saveAs(join(out,file));
    const body=clean(execFileSync('pdftotext',['-layout',join(out,file),'-'],{encoding:'utf8'}));
    const extractedPages=body.split('\f').filter(x=>x.trim().length>0);assert.equal(extractedPages.length,pages);
    for(const l of doc.lines){assert.equal(body.split(l.designation).length-1,1,'PDF line '+l.designation);}
    for(const amount of [30000,6000,36000])assert.ok(body.includes(moneyFmt(amount)),'PDF amount '+amount);
    assert.ok(body.includes(doc.number));assert.deepEqual(await db(),baseline);
    const after=await raw();for(const store of Object.keys(before.hashes))if(!['settings','pdfArchives'].includes(store))assert.equal(after.hashes[store],before.hashes[store],store);
    const afterArchives=await readArchives(),archived=afterArchives.filter(x=>x.key===expectedArchiveId);
    const hash=sha(await readFile(join(out,file)));
    assert.equal(archived.length,1,'canonical archive key cardinality');assert.equal(archived[0].id,expectedArchiveId,'stored archive identity');assert.equal(archived[0].sha,hash,'recorded SHA-256');assert.equal(archived[0].bytesSha,hash,'independent SHA-256 of stored PDF bytes');assert.match(archived[0].snapshotSha,/^[a-f0-9]{64}$/);
    assert.deepEqual(afterArchives.filter(x=>x.key!==expectedArchiveId),beforeArchives,'existing archives unchanged');
    row.pdf={file,sha256:hash};row.observed={lines:100,ht:30000,vat:6000,ttc:36000,pages,extractedPages:extractedPages.length,everyLineExactlyOnce:true,archiveMatchesDownload:true,canonicalArchiveIdentity:true,storedBytesShaVerified:true,existingArchivesUnchanged:true,documentsAndCountersUnchanged:true};
   }else if(id==='PES-04.02'){
    const cents=s=>Math.round(Number(clean(s).replace(/ MAD$/,'').replace(/ /g,'').replace(',','.'))*100);
    const readMoney=async l=>{const n=cents(await l.innerText());assert.ok(Number.isSafeInteger(n));return n;};
    const finance=page.locator('[data-os-module="finance"]'),total=page.locator('[data-treasury-balance]'),receipts=page.locator('[data-treasury-received]');
    await click(finance);await headRx('Pilotage financier').waitFor();await page.getByLabel('Période des encaissements',{exact:true}).selectOption('ALL');
    const baseBalance=await readMoney(total),baseReceived=await readMoney(receipts);
    const todayBucket=page.locator('[data-due-bucket="TODAY"] b'),baseToday=await readMoney(todayBucket);
    await click(btn('Retour'));await home.waitFor();
    await newInvoice();const due=await page.getByLabel('Date',{exact:true}).inputValue();assert.match(due,/^\d{4}-\d{2}-\d{2}$/);
    await entry('Date d’échéance',due);await final();const invoice=newRecord(await db());assert.equal(invoice.dueDate,due);assert.equal(invoice.date,due);assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
    await click(btn('Ajouter un paiement'));await entry('Montant du paiement','1200');await click(btn('Enregistrer le paiement'));await page.getByText('Paiement enregistré',{exact:true}).waitFor();
    const paid=newRecord(await db());assert.equal(paid.id,invoice.id);assert.equal(paid.status,'FINALIZED');assert.deepEqual(paid.payments.map(p=>p.amount),[1200]);assert.equal(paid.payments[0].date,due);assert.equal(paid.dueDate,due);
    assert.ok(clean(await page.getByRole('region',{name:'Encaissements'}).locator('.payment-summary div').nth(1).innerText()).includes(moneyFmt(2400)));
    await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='Créer Bon de livraison');return b.length===1&&!b[0].disabled;});
    const before=await raw();actions=0;start=performance.now();
    await click(page.locator('.view-editor .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();await click(finance);await headRx('Pilotage financier').waitFor();
    const period=page.getByLabel('Période des encaissements',{exact:true});if(await period.inputValue()!=='ALL'){actions++;await period.selectOption('ALL');}
    assert.equal(await readMoney(total),baseBalance+240000);assert.equal(await readMoney(receipts),baseReceived+120000);assert.equal(await readMoney(todayBucket),baseToday+240000);
    await click(page.locator('[data-due-bucket="TODAY"]'));await headRx('Agenda financier').waitFor();const target=page.getByRole('button',{name:'Ouvrir '+invoice.number,exact:true});await target.waitFor();assert.match(clean(await target.innerText()),/Aujourd’hui/);assert.ok(clean(await target.locator('.treasury-invoice-amount').innerText()).includes(moneyFmt(2400)));assert.ok((await target.innerText()).includes(due.split('-').reverse().join('/')));
    await click(btn('Retour'));await headRx('Pilotage financier').waitFor();await click(btn('Rapport d’encaissements'));await headRx('Rapport d’encaissements').waitFor();await click(btn('Tout'));
    assert.equal(await readMoney(page.locator('[data-report-total]')),baseReceived+120000);
    const receipt=page.locator('.report-row').filter({hasText:invoice.number});assert.equal(await receipt.count(),1);assert.equal(await readMoney(receipt.locator('b')),120000);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.deepEqual(await raw(),before);row.observed={invoiceTTC:3600,paid:1200,remaining:2400,treasuryDeltaCents:240000,dueTodayDeltaCents:240000,receiptDeltaCents:120000,exactDueAndInvoice:true,oneReceipt:true,allStoreHashesUnchanged:true};
   }else if(id==='PES-04.03'){
    const settings=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open('facture-pwa-production-r9');q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{return await new Promise((ok,bad)=>{const t=d.transaction('settings','readonly'),s=t.objectStore('settings'),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok(Object.fromEntries(k.result.map((x,i)=>[x,v.result[i]])));t.onabort=()=>bad(t.error);t.onerror=()=>bad(t.error)})}finally{d.close()}});
    const ledgerKey='r14-expense-ledger-v1',readLedger=async()=>(await settings())[ledgerKey]??{version:1,revision:0,suppliers:[],expenses:[]};
    const original=await readLedger(),supplierName='Fournisseur fictif PES R24',label='Dépense fictive PES R24',reference='PES-R24-1800';
    assert.ok(original.suppliers.every(x=>x.name!==supplierName));assert.ok(original.expenses.every(x=>x.reference!==reference));
    await click(page.locator('[data-os-module="expenses"]'));await headRx('Dépenses & fournisseurs').waitFor();
    await click(btn('＋ Fournisseur'));await entry('Nom du fournisseur',supplierName);await click(btn('Enregistrer le fournisseur'));await page.getByText('Fournisseur enregistré.',{exact:true}).waitFor();
    const seeded=await readLedger(),supplier=seeded.suppliers.find(x=>x.name===supplierName);assert.ok(supplier);assert.equal(seeded.revision,original.revision+1);assert.deepEqual(seeded.expenses,original.expenses);assert.deepEqual(seeded.suppliers,[...original.suppliers,supplier]);
    const before=await raw(),beforeSettings=await settings(),metrics=page.locator('.expense-metrics b'),paidBefore=clean(await metrics.nth(1).innerText());
    const numeric=s=>Number(s.replace(/ MAD$/,'').replace(/ /g,'').replace(',','.'));assert.ok(Number.isFinite(numeric(paidBefore)));
    actions=0;start=performance.now();
    await click(btn('＋ Nouvelle dépense'));await entry('Libellé de la dépense',label);
    actions++;await page.getByLabel('Fournisseur',{exact:true}).selectOption(supplier.id);await entry('Référence (facultative)',reference);await entry('Montant TTC (MAD)','1800');
    await click(btn('Enregistrer la dépense'));await page.getByText('Dépense enregistrée.',{exact:true}).waitFor();
    const saved=await readLedger(),added=saved.expenses.filter(x=>!seeded.expenses.some(y=>y.id===x.id));assert.equal(added.length,1);const expense=added[0];assert.equal(expense.totalCents,180000);assert.equal(expense.supplierId,supplier.id);assert.equal(expense.supplierName,supplierName);assert.equal(expense.reference,reference);assert.equal(expense.label,label);assert.equal(expense.status,'RECORDED');assert.deepEqual(expense.payments,[]);assert.equal(saved.revision,seeded.revision+1);
    const expenseRow=page.locator('.expense-row').filter({hasText:label});await click(expenseRow.getByRole('button',{name:'Ajouter un règlement',exact:true}));await entry('Montant du règlement (MAD)','1800');await click(btn('Enregistrer le règlement'));await page.getByText('Règlement enregistré.',{exact:true}).waitFor();
    const paid=await readLedger(),actual=paid.expenses.find(x=>x.id===expense.id);assert.equal(actual.payments.length,1);assert.equal(actual.payments[0].amountCents,180000);assert.deepEqual({...actual,payments:[]},expense);assert.equal(paid.revision,seeded.revision+2);assert.deepEqual(paid.suppliers,seeded.suppliers);assert.deepEqual(paid.expenses.filter(x=>x.id!==expense.id),seeded.expenses);
    assert.match(clean(await expenseRow.innerText()),/Réglée/);assert.equal(Math.round((numeric(clean(await metrics.nth(1).innerText()))-numeric(paidBefore))*100),180000);
    actions++;await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();await click(page.locator('[data-os-module="expenses"]'));await headRx('Dépenses & fournisseurs').waitFor();await expenseRow.waitFor();assert.match(clean(await expenseRow.innerText()),/Réglée/);assert.equal(Math.round((numeric(clean(await metrics.nth(1).innerText()))-numeric(paidBefore))*100),180000);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.deepEqual(await readLedger(),paid);const after=await raw(),afterSettings=await settings();for(const k of Object.keys(before.hashes))if(k!=='settings')assert.equal(after.hashes[k],before.hashes[k],k);delete beforeSettings[ledgerKey];delete afterSettings[ledgerKey];assert.deepEqual(afterSettings,beforeSettings);
    row.observed={totalCents:180000,paidCents:180000,oneExpense:true,onePayment:true,supplierAndReferenceExact:true,reportDeltaCents:180000,restoredExact:true,allOtherDataUnchanged:true};
   }else if(id==='PES-02.06'){
    const target=articleTarget,persisted=await memoryState();assert.equal(persisted.catalog.length,1000);assert.deepEqual(persisted.catalog,articleExpected);assert.deepEqual(persisted.catalog.find(x=>x.id===target.id),target);assert.equal(persisted.catalog.filter(x=>norm(x.designation)===norm(target.designation)).length,1);
    const before=await raw();
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Facture',exact:true}));await headRx('Facture · Brouillon').waitFor();
    const picker=page.getByLabel('Article du catalogue',{exact:true});assert.equal(await picker.locator('option').count(),1001);
    actions=0;start=performance.now();
    await click(page.locator('.r10-catalog-picker summary'));await entry('Filtrer les articles',target.designation);
    const option=picker.locator('option').filter({hasText:target.designation});await option.waitFor({state:'attached'});assert.equal(await picker.locator('option').count(),2);assert.equal(await option.getAttribute('value'),target.id);
    actions++;await picker.selectOption(target.id);
    assert.equal(await page.getByRole('textbox',{name:'Désignation 1',exact:true}).innerText(),target.designation);assert.equal(await page.getByLabel('Unité',{exact:true}).inputValue(),target.unit);assert.equal(Number(await page.getByLabel('Prix HT',{exact:true}).inputValue()),target.lastUnitPriceHT);assert.equal(Number(await page.getByLabel('TVA %',{exact:true}).inputValue()),target.vatRate);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;assert.deepEqual(await raw(),before);
    row.observed={catalogCount:1000,restoredCatalogExact:true,articleId:target.id,designation:target.designation,unit:target.unit,priceHT:target.lastUnitPriceHT,vatRate:target.vatRate,oneExactMatch:true,noManualReentry:true,allStoreHashesUnchanged:true};
   }else if(id==='PES-08.04'){
    const before=await raw();start=performance.now();
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(btn('Importer un devis'));await headRx('Importer un devis').waitFor();
    const input=page.getByLabel('Document à importer',{exact:true});
    const csv=[['Client','Client fictif PES'],['Objet','Import incomplet PES'],['Date','14/12/2026'],['DÉSIGNATION','UNITÉ','QUANTITÉ','PRIX UNITAIRE HT','PRIX TOTAL HT','TVA %','Remise %'],['Article fictif','Pièce','2','100','200','20','0'],['Total HT','200'],['TVA 20%','40'],['Total TVA','40']].map(r=>r.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')).join('\n');
    const csvBytes=Buffer.from(csv,'utf8');actions++;await input.setInputFiles({name:'pes-incomplete.csv',mimeType:'text/csv',buffer:csvBytes});
    await page.getByText('! Import bloqué',{exact:true}).waitFor();assert.equal(await btn('Créer le devis').isDisabled(),true);assert.ok(await page.getByText('Non confirmé',{exact:true}).count()>0);assert.deepEqual(await raw(),before);
    const pdfBytes=Buffer.from('%PDF-1.7\nFichier fictif tronqué\n','utf8');actions++;await input.setInputFiles({name:'pes-malformed.pdf',mimeType:'application/pdf',buffer:pdfBytes});
    const error=page.locator('.import-error[role="alert"]');await error.waitFor();assert.ok((await error.innerText()).trim());assert.equal(await btn('Créer le devis').count(),0);assert.deepEqual(await raw(),before);
    await click(btn('Retour'));await home.waitFor();assert.deepEqual(await raw(),before);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={missingTotalBlocked:true,createDisabled:true,malformedPdfRefused:true,abandonedWithoutWrite:true,allStoreHashesUnchanged:true,csvSha256:sha(csvBytes),pdfSha256:sha(pdfBytes)};
   }else if(id==='PES-06.03'){
    const target=clientTarget;assert.ok(target.address.trim()&&target.ice.trim()&&target.ifNumber.trim());
    const persisted=await memoryState();assert.deepEqual(persisted.clients.find(c=>c.id===target.id),target);assert.equal(persisted.clients.filter(c=>c.ice===target.ice).length,1);
    const before=await raw();
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Devis',exact:true}));
    await headRx('Devis · Brouillon').waitFor();actions=0;start=performance.now();
    await click(page.locator('.r10-client-picker summary'));await entry('Filtrer les clients',target.ice||target.company||target.name);
    const picker=page.getByLabel('Choisir un client',{exact:true});await picker.locator('option').filter({hasText:target.company||target.name}).first().waitFor({state:'attached'});
    actions++;await picker.selectOption(target.id);assert.equal(await picker.inputValue(),target.id);
    await click(page.locator('.recipient-card details').filter({has:page.getByText('Adresse et identifiants client',{exact:true})}).locator('summary'));
    assert.equal(await page.getByLabel('Client',{exact:true}).inputValue(),target.company||target.name);
    assert.equal(await page.getByLabel('Adresse client',{exact:true}).inputValue(),target.address);assert.equal(await page.getByLabel('ICE client',{exact:true}).inputValue(),target.ice);assert.equal(await page.getByLabel('IF client',{exact:true}).inputValue(),target.ifNumber);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.deepEqual(await raw(),before);
    row.observed={existingClientId:target.id,nameExact:true,addressExact:true,iceExact:true,ifExact:true,allStoreHashesUnchanged:true,noManualReentry:true};
   }else if(id==='PES-04.04'){
    const initial=await raw(),initialMemory=await memoryState(),initialBusiness=initialMemory.state;
    const serviceName='Prestation fictive sans stock PES R20',clientName='CLIENT SERVICE FICTIF PES R20';
    assert.ok(initialMemory.catalog.every(c=>norm(c.designation)!==norm(serviceName)));assert.ok(initialMemory.clients.every(c=>norm(c.company||c.name)!==norm(clientName)));
    const initialValuation=stockValuationReport(initialBusiness,initialMemory.catalog,initialMemory.documents);
    const checkMemory=async(doc,usage)=>{const m=await memoryState();assert.deepEqual(m.state,initialBusiness);
     assert.deepEqual(stockValuationReport(m.state,m.catalog,m.documents),initialValuation);
     const oldCatalog=new Set(initialMemory.catalog.map(x=>x.id)),oldClients=new Set(initialMemory.clients.map(x=>x.id));
     assert.deepEqual(m.catalog.filter(x=>oldCatalog.has(x.id)),initialMemory.catalog);assert.deepEqual(m.clients.filter(x=>oldClients.has(x.id)),initialMemory.clients);
     const added=m.catalog.filter(x=>!oldCatalog.has(x.id)),clients=m.clients.filter(x=>!oldClients.has(x.id));assert.equal(added.length,1);assert.equal(clients.length,1);
     const item=added[0],client=clients[0];assert.ok(item.id&&client.id);assert.equal(doc.clientId,client.id);
     assert.deepEqual([item.designation,item.unit,item.lastUnitPriceHT,item.vatRate,item.usageCount],[serviceName,'Heure',750,20,usage]);
     assert.deepEqual([client.name,client.company,client.address,client.ice,client.ifNumber,client.phone,client.email,client.usageCount],[clientName,'','','','','','',usage]);
     for(const x of [item,client]){assert.ok(Number.isFinite(Date.parse(x.createdAt))&&Number.isFinite(Date.parse(x.updatedAt)));assert.ok(Date.parse(x.updatedAt)>=Date.parse(x.createdAt));}
     assert.ok(!m.state.profile.classifications.some(x=>x.articleId===item.id));return {item,client};};
    assert.ok(initialBusiness.stock.movements.length>0);start=performance.now();
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Devis',exact:true}));
    await entry('Client',clientName);await entry('Objet','Prestation fictive PES');await entry('Désignation 1',serviceName);await entry('Quantité','2');await entry('Unité','Heure');await entry('Prix HT','750');
    page.once('dialog',dialog=>{assert.match(dialog.message(),/Finaliser ce document/);actions++;return dialog.accept()});await click(btn('Finaliser'));await page.getByRole('heading',{name:/^Devis · .+-[0-9]{4}-[0-9]+$/}).waitFor();
    const quote=newRecord(await db());assert.equal(quote.type,'DEVIS');assert.deepEqual(quote.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate,l.unit]),[[2,750,20,'Heure']]);
    const quoteMemory=await checkMemory(quote,1);
    await click(btn('Créer Facture'));await headRx('Facture · Brouillon').waitFor();await final();
    const finalized=await db(),invoice=finalized.documents.find(d=>d.type==='FACTURE'&&d.sourceDocumentId===quote.id);
    assert.ok(invoice);assert.equal(invoice.status,'FINALIZED');assert.deepEqual(invoice.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate,l.unit]),[[2,750,20,'Heure']]);assert.match(clean(await page.locator('.sticky-total').innerText()),/1 800,00/);
    const invoiceMemory=await checkMemory(invoice,2);assert.equal(invoiceMemory.item.id,quoteMemory.item.id);assert.equal(invoiceMemory.client.id,quoteMemory.client.id);assert.equal(invoiceMemory.item.createdAt,quoteMemory.item.createdAt);assert.equal(invoiceMemory.client.createdAt,quoteMemory.client.createdAt);
    await click(btn('Ajouter un paiement'));await entry('Montant du paiement','1800');await click(btn('Enregistrer le paiement'));await page.getByText('Paiement enregistré',{exact:true}).waitFor();
    const end=await db(),paid=end.documents.find(d=>d.id===invoice.id);assert.equal(paid.status,'PAID');assert.deepEqual(paid.payments.map(p=>p.amount),[1800]);assert.deepEqual(end.documents.filter(d=>prior.has(d.id)),baseline.documents);assert.deepEqual(end.documents.find(d=>d.id===quote.id),quote);assert.equal(end.documents.length,baseline.documents.length+2);
    assert.deepEqual(end.counters,finalized.counters);
    const after=await raw();for(const key of Object.keys(initial.hashes).filter(k=>!['documents','counters','settings','pdfArchives','catalog','clients'].includes(k)))assert.equal(after.hashes[key],initial.hashes[key],key);
    assert.deepEqual(await checkMemory(paid,2),invoiceMemory);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={ht:1500,tva:300,ttc:1800,paid:1800,sourceLinkExact:true,stockAndValuationUnchanged:true,noForcedClassification:true,originalDocumentsPreserved:true,existingCatalogAndClientsUnchanged:true,exactServiceAndClientMemory:true,paymentMemoryUnchanged:true};
   }else if(id==='PES-08.02'){
    await newInvoice();const before=await raw();start=performance.now();
    const quantity=page.getByLabel('Quantité',{exact:true}),price=page.getByLabel('Prix HT',{exact:true});
    const field=async(l,v)=>{actions++;await l.fill(v);await l.press('Tab');actions++;};
    const refused=async(label)=>{page.once('dialog',dialog=>{assert.match(dialog.message(),/Finaliser ce document/);actions++;return dialog.accept()});await click(btn('Finaliser'));await page.getByRole('status').filter({hasText:label}).waitFor();await headRx('Facture · Brouillon').waitFor();assert.deepEqual(await raw(),before);};
    await field(quantity,'0');assert.equal(await quantity.inputValue(),'0');await refused('Article 1 invalide');
    await field(quantity,'20');await field(quantity,'-1');assert.equal(await quantity.inputValue(),'20');assert.deepEqual(await raw(),before);
    await field(price,'NaN');assert.equal(await price.inputValue(),'150');assert.deepEqual(await raw(),before);
    await field(price,'9007199254740992');await refused('Montants hors limites monétaires sûres');
    await field(quantity,'2,5');assert.equal(await quantity.inputValue(),'2.5');await field(price,'100,20');assert.equal(await price.inputValue(),'100.2');
    assert.match(clean(await page.locator('.sticky-total').innerText()),/300,60/);
    await final();const snap=await db(),invoice=newRecord(snap);assert.equal(invoice.status,'FINALIZED');assert.deepEqual(invoice.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate]),[[2.5,100.2,20]]);assert.match(clean(await page.locator('.sticky-total').innerText()),/300,60/);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={zeroQuantityRefused:true,negativeRejected:true,nanRejected:true,unsafeAmountRefused:true,allStoreHashesUnchangedOnRefusal:true,quantity:2.5,priceHT:100.2,ttc:300.6,decimalCommaNormalized:true};
   }else if(id==='PES-02.05'){
    const articleId='pes-restore-stock-01',designation='PES restauration article fictif';
    const initial=await memoryState();assert.deepEqual(initial.catalog.find(x=>x.id===refusalService.id),refusalService);
    assert.equal(initial.state.profile.classifications.find(x=>x.articleId===refusalService.id).kind,'SERVICE');
    const stockBefore=stockValuationReport(initial.state,initial.catalog,initial.documents),item=stockBefore.items.find(x=>x.articleId===articleId);
    assert.equal(item.quantityMilli,100000);assert.equal(item.valueCents,920000);
    // A legitimate finalized delivery in Carton cannot be linked to the tracked Pièce article.
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));
    await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Bon de livraison',exact:true}));
    await entry('Client','CLIENT FICTIF PES');await entry('Objet','PES livraison unité incompatible');await entry('Désignation 1',designation);await entry('Quantité','20');await entry('Unité','Carton');await entry('Prix HT','150');
    page.once('dialog',dialog=>{assert.match(dialog.message(),/Finaliser ce document/);return dialog.accept()});await click(btn('Finaliser'));
    await page.getByRole('heading',{name:/^Bon de livraison · .+-[0-9]{4}-[0-9]+$/}).waitFor();const bl=newRecord(await db());assert.equal(bl.status,'FINALIZED');assert.equal(bl.lines[0].unit,'Carton');assert.equal(bl.lines[0].quantity,20);
    await page.getByRole('status').filter({hasText:'Finalisé · '+bl.number}).waitFor();
    await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='Annuler le document');return b.length===1&&!b[0].disabled});
    await click(page.locator('.view-editor .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();
    const before=await raw(),snapshot=await memoryState();assert.deepEqual(snapshot.state,initial.state);
    const beforeReport=stockValuationReport(snapshot.state,snapshot.catalog,snapshot.documents);assert.deepEqual(beforeReport,stockBefore);
    actions=0;start=performance.now();
    await click(page.locator('[data-os-module="stock"]'));await headRx('Gestion des stocks').waitFor();
    await entry('Rechercher un produit',refusalService.designation);await page.getByText('Aucun produit correspondant.',{exact:true}).waitFor();assert.equal(await page.locator('.stock-item').count(),0);
    await click(btn('Mouvements'));await headRx('Nouveau mouvement').waitFor();
    // The implicit wrapping label includes the option text in some locator implementations.
    // Bind to the only select in the unselected movement form, then inspect real option values.
    const products=page.locator('.stock-form select');await products.waitFor({state:'visible'});
    assert.equal(await products.count(),1,'single initial product selector');
    const options=await products.locator('option').evaluateAll(es=>es.map(e=>({id:e.value,label:e.textContent.trim()})));
    row.stockSelectorDiagnostic={options};
    assert.equal(options.filter(x=>x.id==='').length,1,'placeholder option');
    assert.equal(options.filter(x=>x.id===refusalService.id||x.label.includes(refusalService.designation)).length,0,'service excluded');
    assert.deepEqual(options.filter(x=>x.id===articleId),[{id:articleId,label:designation+' · Pièce'}],'tracked article present with correct unit');
    actions++;await products.selectOption(articleId);await headRx('Nouveau mouvement').waitFor();
    assert.match(clean(await page.locator('.stock-current').innerText()),/100 Pièce/);
    const kind=page.locator('.stock-form select').filter({has:page.locator('option[value="OUT"]')});actions++;await kind.selectOption('OUT');
    const links=page.getByLabel('Bon de livraison (facultatif)',{exact:true});await links.waitFor();
    const deliveryOptions=await links.locator('option').evaluateAll(es=>es.map(e=>({id:e.value,label:e.textContent.trim()})));
    row.stockSelectorDiagnostic.deliveryOptions=deliveryOptions;
    assert.equal(deliveryOptions.filter(x=>x.id==='').length,1,'manual option present');
    assert.equal(deliveryOptions.filter(x=>x.id===JSON.stringify([bl.id,bl.lines[0].id])||x.label.includes(bl.number)).length,0,'incompatible BL excluded');
    // UI prevention is backed by the actual pure domain planners called before writes.
    const s=snapshot.state,v=s.valuation,expected={profileRevision:s.profile.revision,stockRevision:s.stock.revision,valueRevision:v.register.revision};
    const day=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
    assert.ok(day>=bl.date);
    const command={id:'pes-r28-refused-out',kind:'OUT',articleId:refusalService.id,date:day,quantityMilli:1000,reason:'PES tentative interdite'};
    const copy=structuredClone(snapshot);
    assert.throws(()=>proposeStockValue(s.profile,s.stock,v.register,expected,{kind:'MOVE',movement:command,cost:null},snapshot.catalog,day),/Seul un produit explicitement suivi/);
    assert.deepEqual(snapshot,copy,'service planner must not mutate input');
    assert.throws(()=>proposeDelivery(s.profile,s.stock,v.register,expected,{kind:'DELIVERY',movement:{...command,articleId},documentId:bl.id,lineId:bl.lines[0].id},snapshot.catalog,snapshot.documents,day),/Unité du produit incompatible avec le bon de livraison/);
    assert.deepEqual(snapshot,copy,'delivery planner must not mutate input');
    assert.deepEqual(await raw(),before);assert.deepEqual(await memoryState(),snapshot);
    assert.deepEqual(stockValuationReport(snapshot.state,snapshot.catalog,snapshot.documents),beforeReport);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={serviceClassified:true,serviceUnavailableInInventoryAndSelector:true,servicePlannerRefused:true,trackedUnit:'Pièce',deliveryUnit:'Carton',incompatibleDeliveryUnavailable:true,deliveryPlannerRefused:true,quantity:100,valueCents:920000,plannerInputsUnchanged:true,allStoreHashesUnchanged:true};
   }else if(stockCases.includes(id)){
    const articleId='pes-restore-stock-01',designation='PES restauration article fictif';
    const stockState=()=>page.evaluate(async()=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open('facture-pwa-production-r9');r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{return await new Promise((ok,bad)=>{const tx=db.transaction(['settings','catalog','documents'],'readonly'),a=tx.objectStore('settings').get('r16-business-state-v1'),b=tx.objectStore('catalog').getAll(),c=tx.objectStore('documents').getAll();tx.oncomplete=()=>ok({state:a.result,catalog:b.result,documents:c.result});tx.onabort=()=>bad(tx.error);});}finally{db.close();}});
    const report=async()=>{const x=await stockState();return stockValuationReport(x.state,x.catalog,x.documents);};
    const assertStock=async(qty,cents)=>{const x=await report(),item=x.items.find(i=>i.articleId===articleId);assert.equal(item.quantityMilli,qty*1000);assert.equal(item.valueCents,cents);return x;};
    await assertStock(100,920000);
    let deliveryDoc;
    if(id==='PES-02.02'){
     await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));
     await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Bon de livraison',exact:true}));
     await entry('Client','CLIENT FICTIF PES');await entry('Objet','Livraison fictive PES');await entry('Désignation 1',designation);await entry('Quantité','20');await entry('Prix HT','150');
     page.once('dialog',dialog=>{assert.match(dialog.message(),/Finaliser ce document/);return dialog.accept();});await click(btn('Finaliser'));
     await page.getByRole('heading',{name:/^Bon de livraison · .+-[0-9]{4}-[0-9]+$/}).waitFor();
     deliveryDoc=newRecord(await db());assert.equal(deliveryDoc.type,'BL');assert.equal(deliveryDoc.lines[0].unit,'Pièce');assert.equal(deliveryDoc.lines[0].quantity,20);
     // The final heading renders before refresh() completes; navigate() ignores clicks while busy.
     await page.getByRole('status').filter({hasText:'Finalisé · '+deliveryDoc.number}).waitFor();
     // The application switcher is intentionally absent in the editor. A finalized BL
     // exposes a busy-bound action even when its details panel is collapsed.
     const cancelAction=page.locator('.view-editor button').filter({hasText:/^Annuler le document$/});
     await cancelAction.waitFor({state:'attached'});assert.equal(await cancelAction.count(),1);
     await page.waitForFunction(()=>{const matches=[...document.querySelectorAll('.view-editor button')].filter(b=>b.textContent.trim()==='Annuler le document');return matches.length===1&&!matches[0].disabled;});
     await click(page.locator('.view-editor .page-heading').getByRole('button',{name:'Retour',exact:true}));await home.waitFor();
    }
    const docsBefore=await db(),original=await stockState();actions=0;start=performance.now();
    await click(page.locator('[data-os-module="stock"]'));await headRx('Gestion des stocks').waitFor();
    const itemButton=page.locator('.stock-item').filter({hasText:designation});await itemButton.waitFor();assert.match(clean(await itemButton.innerText()),/100 Pièce/);assert.match(clean(await itemButton.innerText()),/9200,00 MAD/);
    await click(itemButton);await headRx('Nouveau mouvement').waitFor();assert.match(clean(await page.locator('.stock-current').innerText()),/100 Pièce/);
    const select=async(label,value)=>{actions++;const field=label==='Type de mouvement'?page.locator('.stock-form select').filter({has:page.locator('option[value="OUT"]')}):page.getByLabel(label,{exact:true});await field.waitFor();assert.equal(await field.count(),1);await field.selectOption(value);assert.equal(await field.inputValue(),value);};
    const submit=async()=>{page.once('dialog',dialog=>{assert.match(dialog.message(),/Enregistrer ce mouvement définitif/);actions++;return dialog.accept()});await click(btn('Enregistrer le mouvement'));};
    const saved=async()=>{await page.getByText('Mouvement enregistré.',{exact:true}).waitFor();};
    const move=async(kind,qty,reason,bl)=>{await select('Type de mouvement',kind);await entry('Quantité (Pièce)',String(qty));if(bl)await select('Bon de livraison (facultatif)',JSON.stringify([bl.id,bl.lines[0].id]));await entry('Motif',reason);await submit();};
    const outReason='PES sortie fictive';
    if(id==='PES-02.03'){
     await select('Type de mouvement','IN');await entry('Quantité (Pièce)','50');await select('Certitude du coût','CONFIRMED');await entry('Prix d’achat total HT (MAD)','5500');await entry('Référence justificative','PES entrée 50 × 110');await entry('Motif','PES réception fictive');await submit();await saved();
     const received=await assertStock(150,1470000);assert.equal(received.movements.at(-1).inCostCents,550000);
     await move('OUT',30,outReason);await saved();
     const result=await assertStock(120,1176000),out=result.movements.find(m=>m.reason===outReason);
     assert.equal(out.outCostCents,294000);assert.equal(out.deltaMilli,-30000);assert.equal(out.valueAfterCents,1176000);
     assert.match(clean(await page.locator('.stock-movement').filter({hasText:outReason}).innerText()),/2940,00 MAD/);
     await click(btn('Inventaire'));assert.match(clean(await itemButton.innerText()),/120 Pièce/);assert.match(clean(await itemButton.innerText()),/11760,00 MAD/);
     row.observed={beforeQuantity:100,beforeValueCents:920000,receivedQuantity:50,receiptCostCents:550000,valueBeforeIssueCents:1470000,cmupCents:9800,issuedQuantity:30,outCostCents:294000,remainingQuantity:120,remainingValueCents:1176000};
    }else{
     await move('OUT',20,outReason,deliveryDoc);await saved();const after=await assertStock(80,736000),out=after.movements.find(m=>m.reason===outReason);
     assert.equal(out.deltaMilli,-20000);assert.equal(out.outCostCents,184000);const outRow=page.locator('.stock-movement').filter({hasText:outReason});await outRow.waitFor();
     if(id==='PES-02.02'){
      assert.equal(out.delivery.documentId,deliveryDoc.id);assert.equal(out.delivery.lineId,deliveryDoc.lines[0].id);assert.match(clean(await outRow.innerText()),new RegExp('BL : '+deliveryDoc.number));
      const beforeRefusal=await raw();await move('OUT',81,'PES sortie excessive refusée');
      await page.getByRole('alert').filter({hasText:/Stock négatif ou hors limite/}).waitFor();assert.deepEqual(await raw(),beforeRefusal);await assertStock(80,736000);
      row.observed={opening:100,issued:20,remaining:80,deliveryLinked:true,overIssueRefused:true,allStoresUnchangedOnRefusal:true,outCostCents:184000};
     }else{
      const beforeCorrection=await stockState();await click(outRow.getByRole('button',{name:'Corriger',exact:true}));await headRx('Corriger un mouvement').waitFor();
      await entry('Motif','PES contre-mouvement fictif');await submit();await saved();const corrected=await assertStock(100,920000);
      const current=await stockState(),reversal=current.state.stock.movements.at(-1);
      assert.equal(reversal.kind,'REVERSAL');assert.equal(reversal.reversesId,out.id);assert.deepEqual(current.state.stock.movements.slice(0,-1),beforeCorrection.state.stock.movements);
      assert.equal(corrected.movements.filter(m=>m.reversesId===out.id).length,1);
      assert.match(clean(await outRow.innerText()),/Corrigé par contre-mouvement/);assert.equal(await outRow.getByRole('button',{name:'Corriger',exact:true}).count(),0);
      const beforeReload=await raw();await page.reload();actions++;await home.waitFor();await click(page.locator('[data-os-module="stock"]'));await headRx('Gestion des stocks').waitFor();await click(btn('Mouvements'));await outRow.waitFor();assert.equal(await outRow.getByRole('button',{name:'Corriger',exact:true}).count(),0);assert.deepEqual(await raw(),beforeReload);
      row.observed={opening:100,issued:20,afterIssue:80,restoredQuantity:100,restoredValueCents:920000,originalJournalPreserved:true,oneReversal:true,repeatUnavailableAfterReload:true};
     }
    }
    const end=await stockState();assert.deepEqual(end.state.stock.movements.slice(0,original.state.stock.movements.length),original.state.stock.movements);
    assert.deepEqual(await db(),docsBefore);row.observed.documentsAndCountersUnchanged=true;
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
   }else if(id==='PES-06.02'){
    assert.equal(baseline.documents.length,1000);const target=baseline.documents.find(d=>d.id===searchData.id);assert.equal(target.number,searchData.number);assert.equal(target.status,'FINALIZED');
    const before=await raw();await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));actions=0;start=performance.now();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();
    await entry('Rechercher un document',target.number);
    const result=page.locator('.history-row').filter({hasText:target.number});await result.waitFor();assert.equal(await page.locator('.history-row').count(),1);await click(result);await headRx('Facture · '+target.number).waitFor();
    assert.match(clean(await page.locator('.sticky-total').innerText()),/360,00/);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.deepEqual(await raw(),before);row.observed={documentCount:1000,exactNumber:target.number,oneResult:true,correctInvoiceOpened:true,ttc:360,allStoreHashesUnchanged:true};
   }else if(id==='PES-08.03'){
    await newInvoice();await final();const finalized=await db(),invoice=newRecord(finalized);const initial=await raw();
    const shift=(date,days)=>{const d=new Date(date+'T12:00:00.000Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
    const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
    const tomorrow=shift(today,1),earlier=shift(invoice.date,-1);
    start=performance.now();await click(btn('Ajouter un paiement'));await entry('Montant du paiement','1200');
    const refuse=async(date,message)=>{await entry('Date du paiement',date);await click(btn('Enregistrer le paiement'));await page.getByRole('status').filter({hasText:message}).waitFor();assert.deepEqual(await raw(),initial);assert.equal(await page.locator('.payment-row').count(),0);};
    await refuse(tomorrow,'Un encaissement réel ne peut pas être daté dans le futur.');
    await refuse(earlier,'Paiement invalide');
    await click(btn('Fermer la saisie'));
    page.once('dialog',dialog=>{assert.match(dialog.message(),/Annuler ce document/);actions++;return dialog.accept()});
    await click(btn('Annuler le document'));await page.getByText('Document annulé',{exact:true}).waitFor();
    const cancelled=await db(),doc=newRecord(cancelled);assert.equal(doc.id,invoice.id);assert.equal(doc.status,'CANCELLED');assert.equal(doc.number,invoice.number);assert.deepEqual(doc.payments,[]);assert.deepEqual(cancelled.counters,finalized.counters);
    const counterKey='FACTURE:'+invoice.date.slice(0,4);assert.equal(cancelled.counters.find(c=>c.key===counterKey).last,(baseline.counters.find(c=>c.key===counterKey)?.last??0)+1);
    const cancelledRaw=await raw();assert.equal(await btn('Ajouter un paiement').count(),0);
    await page.reload();actions++;await home.waitFor();await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();
    await entry('Rechercher un document',invoice.number);const result=page.locator('.history-row').filter({hasText:invoice.number});await result.waitFor();assert.equal(await result.count(),1);await click(result);await headRx('Facture · '+invoice.number).waitFor();
    assert.equal(await btn('Ajouter un paiement').count(),0);assert.equal(await page.locator('.payment-row').count(),0);assert.deepEqual(await raw(),cancelledRaw);assert.deepEqual(await db(),cancelled);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={futureRefused:true,beforeInvoiceRefused:true,allStoreHashesUnchangedOnRefusal:true,cancelledNotPayable:true,cancelledNumberPreserved:true,reloadExact:true,paid:0};
   }else if(id==='PES-07.01'){
    await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
    const before=await raw();
    const cleared=await page.evaluate(async()=>{const registrations=await navigator.serviceWorker.getRegistrations();for(const r of registrations)await r.unregister();const names=await caches.keys();for(const k of names)await caches.delete(k);return {registrations:(await navigator.serviceWorker.getRegistrations()).length,caches:(await caches.keys()).length};});
    assert.deepEqual(cleared,{registrations:0,caches:0});
    await page.goto('about:blank');
    const networkBefore=rootNavigations;actions++;start=performance.now();
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});await home.waitFor();
    const create=page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true});
    await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
    await create.waitFor();await page.waitForFunction(()=>{const b=document.querySelector('.os-quick .os-primary');return b instanceof HTMLButtonElement&&!b.disabled;});assert.ok(await create.isEnabled());
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.ok(rootNavigations>networkBefore);assert.deepEqual(await raw(),before);
    row.observed={serviceWorkersRemoved:true,cacheStorageEmpty:true,originNavigationServed:true,homeInteractive:true,allStoreHashesUnchanged:true};
   }else if(id==='PES-07.05'){
    const before=await raw();await click(page.locator('[data-os-module="smart-calculator"]'));await headRx('Smart Calculator').waitFor();
    await click(btn('Ouvrir l’exemple Import et distribution'));await headRx('Données du scénario').waitFor();
    await entry('Prix central HT / kg','250');await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();
    // Diagnostic only: capture/bubble around actual trusted click dispatch; not a substitute for the unchanged end-to-end wall timer.
    await page.evaluate(()=>{const t=new WeakMap(),rows=[];window.__pesScDispatch=rows;
     const label=e=>{const x=e.target instanceof Element?e.target:null;if(!x||!e.isTrusted)return null;if(x.closest('.sc-check input[type=checkbox]'))return 'ack';const b=x.closest('button');return ({'Modifier et recalculer':'modify','Revoir les hypothèses':'review','Calculer et comparer':'calculate'})[b?.textContent.trim()]??null;};
     window.addEventListener('click',e=>{const k=label(e);if(k)t.set(e,{k,at:performance.now()})},true);
     window.addEventListener('click',e=>{const v=t.get(e);if(v)rows.push({phase:v.k,ms:performance.now()-v.at})},false);
    });
    const results=page.locator('.sc-mobile-results'),measurements=[],readDurations=[],cycleDurations=[],stages=[];actions=0;start=performance.now();
    for(let index=0;index<20;index++){
     const cycleStart=performance.now(),phase={modify:0,review:0,ack:0,calculate:0};
     let mark=performance.now();
     if(index){await click(btn('Modifier et recalculer'));await headRx('Données du scénario').waitFor();phase.modify=performance.now()-mark;mark=performance.now();await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();phase.review=performance.now()-mark;}
     mark=performance.now();await page.locator('.sc-check input[type=checkbox]').check();actions++;phase.ack=performance.now()-mark;
     mark=performance.now();await click(btn('Calculer et comparer'));await headRx('Résultats simulés').waitFor();phase.calculate=performance.now()-mark;stages.push(phase);
     // Same rendered text and exact assertions, one browser round-trip instead of four.
     const readStart=performance.now();
     const texts=await results.evaluate(el=>{const metric=label=>{const matches=[...el.querySelectorAll('.sc-metric')].filter(x=>x.innerText.includes(label));if(matches.length!==1)throw Error('Metric cardinality '+label);const value=matches[0].querySelector('strong');if(!value)throw Error('Missing metric');return value.innerText;};const profit=el.querySelector('[data-sc-profit]'),compare=document.querySelector('.sc-compare');if(!profit||!compare)throw Error('Missing result');return [profit.innerText,metric('Coût économique'),metric('Seuil théorique de prix HT'),compare.innerText];});
     const [actual,cost,threshold,comparison]=texts.map(clean);
     readDurations.push(performance.now()-readStart);
     assert.equal(actual,'560,00 MAD');assert.equal(cost,'1 440,00 MAD');assert.match(threshold,/^180(?:[,.]00)?\s/);
     const value={profit:actual,cost,threshold,comparison};if(measurements.length)assert.deepEqual(value,measurements[0]);measurements.push(value);cycleDurations.push(performance.now()-cycleStart);
    }
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    const clickDispatch=await page.evaluate(()=>window.__pesScDispatch??[]);assert.equal(measurements.length,20);assert.deepEqual(await raw(),before);
    // Preserve a like-for-like result screenshot before the extra replay notice.
    await shot();
    // Additional post-measurement replay proof, not part of the unchanged 20-cycle timer.
    await btn('Vérifier le calcul').click();await page.getByText('Calcul vérifié. Aucun enregistrement ni transfert effectué.',{exact:true}).waitFor();assert.deepEqual(await raw(),before);
    row.observed={recalculations:20,identical:true,profit:560,cost:1440,threshold:180,allStoreHashesUnchanged:true,centralWireReplayVerified:true,results:measurements,readDurations,cycleDurations,stages,clickDispatch,measurementMethod:'same-ui-actions-single-rendered-text-read-v2'};
   }else if(id==='PES-03.06'){
    row.scope='commercial-candidate-qa-loopback-stale-quote';
    const read=()=>page.evaluate(async()=>{const d=await new Promise((ok,bad)=>{const req=indexedDB.open('facture-pwa-production-r9');req.onupgradeneeded=()=>req.transaction.abort();req.onsuccess=()=>ok(req.result);req.onerror=()=>bad(req.error);});try{return await new Promise((ok,bad)=>{const t=d.transaction('smartCalculations','readonly'),r=t.objectStore('smartCalculations').get('registry-v1');t.oncomplete=()=>ok(r.result);t.onabort=()=>bad(t.error);});}finally{d.close();}});
    const openCalculator=async()=>{await click(page.locator('[data-os-module="smart-calculator"]'));await headRx('Smart Calculator').waitFor();};
    const calculate=async()=>{await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();await page.locator('.sc-check input[type=checkbox]').check();actions++;await click(btn('Calculer et comparer'));await headRx('Résultats simulés').waitFor();};
    const storeStatus=page.locator('[data-sc-store-status]');
    const before=await raw(),original=await read();
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
    await page.reload();await home.waitFor();await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
    actions=0;start=performance.now();await openCalculator();await click(btn('Ouvrir l’exemple Import et distribution'));await headRx('Données du scénario').waitFor();
    await entry('Prix central HT / kg','250');
    assert.equal(await page.getByLabel('Prix favorable HT · MAD/kg',{exact:true}).inputValue(),'275');
    assert.equal(await page.getByLabel('Prix défavorable HT · MAD/kg',{exact:true}).inputValue(),'225');
    await click(btn('Créer un brouillon local'));await storeStatus.filter({hasText:'Brouillon sauvegardé'}).waitFor();
    await calculate();await click(btn('Enregistrer et valider'));await storeStatus.filter({hasText:'Simulation validée et sauvegardée'}).waitFor();
    const saved=await read(),sim=saved.simulations.find(x=>!original.simulations.some(y=>y.id===x.id));assert.ok(sim);assert.equal(sim.draft.price,'250');assert.equal(sim.versions.length,1);assert.equal(sim.versions[0].revision,sim.revision);
    const old=await context.newPage();old.setDefaultTimeout(20000);old.on('pageerror',e=>row.errors.push(e.message));old.on('crash',()=>row.errors.push('review browser crash'));
    const oldButton=name=>old.getByRole('button',{name,exact:true}),sealed=old.locator('[data-pes-quote-review]');
    actions++;await old.goto(origin);await old.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();
    await click(old.locator('[data-os-module="smart-calculator"]'));await old.getByRole('heading',{name:'Smart Calculator',exact:true}).waitFor();
    await click(old.locator('[data-sc-resume-id="'+sim.id+'"]'));
    await click(oldButton('Préparer le devis QA'));
    await sealed.locator('[data-pes-reviewed-revision]').waitFor();
    assert.equal(await sealed.locator('[data-pes-reviewed-revision]').innerText(),String(sim.revision));
    assert.equal(await sealed.locator('[data-pes-reviewed-price]').innerText(),'250');
    assert.deepEqual(await read(),saved);
    assert.deepEqual(await db(),baseline);
    await click(btn('Fermer le brouillon'));await headRx('Choisir un modèle').waitFor();
    originUnavailable=true;deniedRequests=0;let offlineMode='browser-offline',offlineError=null;
    try{
     await context.setOffline(true);actions++;
     try{await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();}
     catch(e){assert.equal(engine,'webkit');assert.match(String(e),/WebKit encountered an internal error/);assert.ok(evidence.offlineControl.every(x=>x.emulatedReload==='FAIL'&&x.originOutageReload==='PASS'));offlineError=String(e);offlineMode='origin-outage-control';await context.setOffline(false);await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();}
     assert.equal(await page.evaluate(()=>navigator.onLine),offlineMode==='origin-outage-control');
     const probe=deniedRequests;await assert.rejects(fetch(origin+'/__pes-unavailable?simulation='+repeat,{signal:AbortSignal.timeout(5000)}));assert.ok(deniedRequests>probe);
     assert.deepEqual(await read(),saved);
     await openCalculator();await click(page.locator('[data-sc-resume-id="'+sim.id+'"]'));await headRx('Données du scénario').waitFor();
     assert.equal(await page.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'250');
     await entry('Prix central HT / kg','260');await click(btn('Enregistrer maintenant'));await storeStatus.filter({hasText:'Brouillon sauvegardé'}).waitFor();
     const updated=await read(),changed=updated.simulations.find(x=>x.id===sim.id);assert.equal(changed.draft.price,'260');assert.ok(changed.revision>sim.revision);
     assert.deepEqual(changed.versions,sim.versions);
     assert.deepEqual(updated.simulations.filter(x=>x.id!==sim.id),saved.simulations.filter(x=>x.id!==sim.id));
     assert.deepEqual(updated.quoteReceipts,saved.quoteReceipts);
     const after=await raw();assert.equal(after.version,before.version);assert.notEqual(after.hashes.smartCalculations,before.hashes.smartCalculations);
     for(const k of Object.keys(before.hashes).filter(k=>k!=='smartCalculations'))assert.equal(after.hashes[k],before.hashes[k],k);
     await calculate();
     assert.ok(await btn('Préparer le devis QA').isDisabled(),'La version modifiée non revue ne doit pas être transférable');
     await sealed.getByLabel('Confirmer la revue du devis fictif',{exact:true}).check();actions++;
     await click(oldButton('Créer le devis QA depuis cette revue'));
     const refusal=sealed.getByRole('alert');await refusal.waitFor();
     assert.equal(await refusal.innerText(),'Revue périmée : aucun devis créé.');
     assert.equal(await sealed.locator('[data-pes-reviewed-revision]').innerText(),String(sim.revision));
     assert.deepEqual(await raw(old),after);assert.deepEqual(await raw(),after);
     assert.deepEqual(await read(),updated);assert.deepEqual(await db(),baseline);
     row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
     const file=id+'-r'+repeat+'-stale.png',bytes=await old.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});row.extraProof={file,sha256:sha(bytes)};
     row.observed={validatedVersionPreserved:true,newDraftPrice:260,originalPrice:250,allOtherStoresUnchanged:true,noQuoteOrReceiptWrite:true,originOutageProved:true,offlineMode,offlineError,exactOldRevisionReviewed:true,unvalidatedNewRevisionBlocked:true,staleTransferDirectlyTested:true};
     await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status='PASS';continue;
    }finally{await context.setOffline(false);originUnavailable=false;await old.close();}
   }else if(id==='PES-03.01'||id==='PES-03.02'){
    const adverse=id==='PES-03.02';
    const before=await raw();actions=0;start=performance.now();
    await click(page.locator('[data-os-module="smart-calculator"]'));await headRx('Smart Calculator').waitFor();
    await click(btn('Ouvrir l’exemple Import et distribution'));await headRx('Données du scénario').waitFor();
    for(const [group,inputs] of [
     ['Achat et change',[['Achat du lot · USD',adverse?'880':'800'],['Change douane · MAD/USD','10'],['Change paiement · MAD/USD','10']]],
     ['Douane et TVA',[['Droit de douane manuel · %','5'],['TVA import manuelle · %','10'],['Récupération TVA manuelle · %','50']]],
     ['Frais et quantités',[['Frais bancaires · MAD',adverse?'88':'80'],['Transformation · MAD',adverse?'330':'300'],['Quantité entrée · kg','100'],['Quantité vendable · kg','100']]]
    ]){
     await click(page.locator('.sc-input-details summary').filter({has:page.getByText(group,{exact:true})}));
     for(const [label,value] of inputs)await entry(label,value);
    }
    await entry('Prix central HT / kg',adverse?'117':'130');await entry('Prix favorable HT · MAD/kg',adverse?'130':'143');await entry('Prix défavorable HT · MAD/kg',adverse?'105':'117');
    await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();
    await page.locator('.sc-check input[type=checkbox]').check();actions++;await click(btn('Calculer et comparer'));await headRx('Résultats simulés').waitFor();
    const results=page.locator('.sc-mobile-results');
    const moneyCents=async locator=>{const rendered=clean(await locator.innerText());assert.match(rendered,/^\d[\d ]*,\d{2} MAD$/);return BigInt(rendered.replace(/ MAD$/,'').replace(/[ ,]/g,''));};
    const cost=await moneyCents(results.locator('.sc-metric').filter({hasText:'Coût économique'}).locator('strong'));
    const profit=await moneyCents(results.locator('[data-sc-profit]'));
    assert.equal(cost,adverse?1012000n:920000n);assert.equal(profit,adverse?158000n:380000n);
    assert.match(clean(await results.locator('.sc-metric').filter({hasText:'Seuil théorique de prix HT'}).locator('strong').innerText()),adverse?/^101,20\s/:/^92(?:,00)?\s/);
    await click(btn('Expert'));await click(btn('Afficher le diagnostic technique'));
    const diagnostic=JSON.parse(await page.locator('[data-sc-diagnostic]').innerText());
    const sales=diagnostic.cash.events.filter(e=>e.kind==='SALE');assert.equal(sales.length,1);
    const quantity=BigInt(diagnostic.draft.contract.inputs.variables.find(v=>v.id==='qtyOut').value.decimal);
    const price=BigInt(diagnostic.draft.contract.inputs.variables.find(v=>v.id==='price').value.decimal);
    const revenue=BigInt(sales[0].minor);assert.equal(quantity,100n);assert.equal(price,adverse?117n:130n);assert.equal(revenue,adverse?1170000n:1300000n);assert.equal(revenue-cost,profit);
    const unitMargin=profit/quantity;assert.equal(profit%quantity,0n);assert.equal(unitMargin,adverse?1580n:3800n);if(adverse)assert.equal(profit-380000n,-222000n);
    await click(btn('Masquer le diagnostic technique'));
    await click(btn('Vérifier le calcul'));await page.getByText('Calcul vérifié. Aucun enregistrement ni transfert effectué.',{exact:true}).waitFor();
    assert.deepEqual(await raw(),before);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={quantity:Number(quantity),unit:'kg',unitCost:Number(cost/quantity)/100,salePriceHT:Number(price),revenueHT:Number(revenue)/100,cost:Number(cost)/100,profit:Number(profit)/100,unitMargin:Number(unitMargin)/100,unitMarginDerived:true,allStoreHashesUnchanged:true,centralWireReplayVerified:true,...(adverse?{deltaVsNormal:Number(profit-380000n)/100}:{})};
   }else if(id==='PES-03.03'){
    const before=await raw();start=performance.now();
    await click(page.locator('[data-os-module="smart-calculator"]'));await headRx('Smart Calculator').waitFor();
    await click(btn('Ouvrir l’exemple Import et distribution'));await headRx('Données du scénario').waitFor();
    const results=page.locator('.sc-mobile-results'),values=[];
    for(const [price,profit] of [['250','560,00 MAD'],['180','0,00 MAD'],['170','-80,00 MAD']]){
     if(values.length){await click(page.getByRole('navigation',{name:'Étapes de simulation'}).getByRole('button').nth(1));await headRx('Données du scénario').waitFor();}
     await entry('Prix central HT / kg',price);await click(btn('Revoir les hypothèses'));await headRx('Revoir les hypothèses').waitFor();
     await page.locator('.sc-check input[type=checkbox]').check();actions++;await click(btn('Calculer et comparer'));await headRx('Résultats simulés').waitFor();
     const actual=clean(await results.locator('[data-sc-profit]').innerText());assert.equal(actual,profit);
     const metrics=results.locator('.sc-metric');
     assert.equal(clean(await metrics.filter({hasText:'Coût économique'}).locator('strong').innerText()),'1 440,00 MAD');
     const threshold=clean(await metrics.filter({hasText:'Seuil théorique de prix HT'}).locator('strong').innerText());assert.match(threshold,/^180(?:[,.]00)?\s/);
     values.push({price:Number(price),profit:Number(profit.split(' ')[0].replace(',','.'))});
    }
    assert.deepEqual(await raw(),before);row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={cost:1440,threshold:180,results:values,allStoreHashesUnchanged:true};
   }else if(id==='PES-01.02'){
    const shape=doc=>doc.lines.map(l=>[l.designation,l.quantity,l.unit,l.unitPriceHT,l.vatRate,l.discountPercent]);
    const expected=[['Article A fictif',20,150,20]];
    const checkLines=doc=>assert.deepEqual(doc.lines.map(l=>[l.designation,l.quantity,l.unitPriceHT,l.vatRate]),expected);
    const finalizeAs=async(label)=>{page.once('dialog',dialog=>{assert.match(dialog.message(),/Finaliser ce document/);actions++;return dialog.accept()});await click(btn('Finaliser'));await page.getByRole('heading',{name:new RegExp('^'+label+' · .+-[0-9]{4}-[0-9]+$')}).waitFor();};
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Devis',exact:true}));
    await entry('Client','CLIENT FICTIF PES');await entry('Objet','Cycle fictif PES');await entry('Désignation 1','Article A fictif');await entry('Quantité','20');await entry('Prix HT','150');
    await finalizeAs('Devis');const quote=newRecord(await db());assert.equal(quote.type,'DEVIS');checkLines(quote);
    const beforeCycle=await db();actions=0;start=performance.now();
    const added=async(type,source,status)=>{const snap=await db(),rows=snap.documents.filter(d=>!prior.has(d.id)&&d.type===type&&d.sourceDocumentId===source.id);assert.equal(rows.length,1);const doc=rows[0];assert.equal(doc.status,status);assert.equal(doc.client,quote.client);assert.equal(doc.object,quote.object);assert.deepEqual(shape(doc),shape(quote));return doc;};
    await click(btn('Créer Bon de livraison'));await headRx('Bon de livraison · Brouillon').waitFor();const blDraft=await added('BL',quote,'DRAFT');assert.equal(blDraft.number,'');
    await finalizeAs('Bon de livraison');const bl=await added('BL',quote,'FINALIZED');assert.equal(bl.id,blDraft.id);
    await click(btn('Créer Facture'));await headRx('Facture · Brouillon').waitFor();const invoiceDraft=await added('FACTURE',bl,'DRAFT');assert.equal(invoiceDraft.number,'');
    await final();const invoice=await added('FACTURE',bl,'FINALIZED');assert.equal(invoice.id,invoiceDraft.id);assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
    const completed=await db();assert.deepEqual(completed.documents.filter(d=>prior.has(d.id)),baseline.documents);assert.deepEqual(completed.documents.find(d=>d.id===quote.id),quote);assert.equal(completed.documents.length,baseline.documents.length+3);
    for(const doc of [bl,invoice]){const key=doc.type+':'+doc.date.slice(0,4);assert.equal(completed.counters.find(c=>c.key===key).last,(beforeCycle.counters.find(c=>c.key===key)?.last??0)+1);}
    await click(page.locator('.commercial-timeline summary'));await click(page.getByRole('button',{name:'Ouvrir '+bl.number,exact:true}));await headRx('Bon de livraison · '+bl.number).waitFor();
    await click(btn('Créer Facture'));await headRx('Facture · conversion à vérifier').waitFor();assert.deepEqual(await db(),completed);
    await click(page.locator('.conversion-review').getByRole('button').filter({hasText:invoice.number}));await headRx('Facture · '+invoice.number).waitFor();assert.deepEqual(await db(),completed);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={ttc:3600,quantity:20,unitHT:150,sourceLinks:true,linesAndClientPreserved:true,oneBLAndInvoice:true,repeatOpensExisting:true,priorDocumentsPreserved:true,counterIncrements:true};
   }else if(id==='PES-05.02'){
    // The pinned backup must genuinely contain stock and simulation records, not empty stores.
    const initialBase=parseDocumentVersionBackup(restoreWire.core.archive.base).base;
    assert.ok(initialBase.business?.stock?.movements.length>=2,'Fixture stock required');assert.ok(restoreWire.core.simulations.simulations.some(s=>s.id==='pesRestoreSimulation'&&s.versions.length===1),'Validated fixture simulation required');
    await newInvoice();await final();const newSale=newRecord(await db());assert.equal(newSale.status,'FINALIZED');
    await click(btn('PDF / Partager'));await headRx('PDF · V1').waitFor();await page.locator('canvas[data-ready="true"]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
    await page.reload();await home.waitFor();await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
    const original=await raw();assert.equal(original.version,17);
    start=performance.now();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}));await click(page.getByText('Sauvegardes et restauration',{exact:true}));await headRx('Sauvegarde locale').waitFor();
    await entry('Nouvelle phrase secrète',phrase);await entry('Confirmer la phrase secrète',phrase);const dl=page.waitForEvent('download');await click(btn('Créer la sauvegarde chiffrée V16'));const downloaded=await dl;
    assert.equal(downloaded.suggestedFilename(),'FACTEA-V16.factea');await page.getByText('Copie V16 chiffrée et vérifiée.',{exact:true}).waitFor();
    const bytes=await readFile(await downloaded.path());const {decryptOsBackup}=await import('../../src/data/encryptedBackup.ts');const exported=await decryptOsBackup(bytes,phrase),exportedBase=parseDocumentVersionBackup(exported.core.archive.base).base;
    assert.ok(exportedBase.documents.some(d=>d.id===newSale.id&&d.number===newSale.number));assert.deepEqual(exportedBase.business.stock,initialBase.business.stock);assert.deepEqual(exportedBase.business.valuation,initialBase.business.valuation);assert.deepEqual(exported.core.simulations,restoreWire.core.simulations);
    assert.ok(exported.core.archive.archives.some(a=>a.id===JSON.stringify([newSale.id,1])));assert.deepEqual(await raw(),original);
    const fresh=await browser.newContext({viewport:evidence.viewport,acceptDownloads:true});
    await fresh.route('**/*',r=>{const u=r.request().url();return u.startsWith(origin+'/')||u.startsWith('blob:')||u.startsWith('data:')?r.continue():(row.external.push(new URL(u).origin),r.abort());});
    try{
     const p2=await fresh.newPage();p2.setDefaultTimeout(20000);p2.on('pageerror',e=>row.errors.push(e.message));p2.on('crash',()=>row.errors.push('browser crash'));
     await p2.goto(origin);await p2.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();actions++;
     await p2.getByLabel('Choisir une copie V16').setInputFiles({name:'pes-export.factea',mimeType:'application/octet-stream',buffer:bytes});actions++;
     await p2.getByLabel('Phrase secrète de la copie').fill(phrase);actions++;await p2.getByRole('button',{name:'Vérifier la copie V16',exact:true}).click();actions++;await p2.getByText(/Copie V16 authentifiée :/).waitFor();
     await p2.getByRole('checkbox').check();actions++;await p2.getByLabel('Phrase secrète de la copie').fill(phrase);actions++;await p2.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();actions++;
     await p2.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await p2.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));assert.deepEqual(await raw(p2),original);
     await p2.reload();actions++;await p2.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await p2.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));assert.deepEqual(await raw(p2),original);
     const file=id+'-r'+repeat+'-restored.png',proof=await p2.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});row.extraProof={file,sha256:sha(proof)};
    }finally{await fresh.close();}
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={freshProfileRestored:true,reloadExact:true,allStoreHashesExact:true,sourceUnchanged:true,valuationPreserved:true,stockMovements:exportedBase.business.stock.movements.length,simulations:exported.core.simulations.simulations.length,pdfCount:exported.core.archive.archives.length,storeCount:Object.keys(original.hashes).length,exportSha256:sha(bytes)};
   }else if(id==='PES-05.05'){
    await newInvoice();await click(btn('Enregistrer'));await page.getByText('Brouillon enregistré',{exact:true}).waitFor();const original=await db(),draft=newRecord(original);assert.equal(draft.status,'DRAFT');
    const second=await context.newPage();second.setDefaultTimeout(20000);second.on('pageerror',e=>row.errors.push(e.message));second.on('crash',()=>row.errors.push('browser crash'));
    try{
     await second.goto(origin);await second.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await second.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}).click();
     await second.getByRole('heading',{name:'Historique',exact:true}).waitFor();await second.getByLabel('Rechercher un document',{exact:true}).fill('CLIENT FICTIF PES');
     const secondRow=second.locator('.history-row').filter({hasText:'CLIENT FICTIF PES'});await secondRow.waitFor();assert.equal(await secondRow.count(),1);await secondRow.click();
     await second.getByRole('heading',{name:'Facture · Brouillon',exact:true}).waitFor();assert.equal(await second.getByRole('textbox',{name:'Objet',exact:true}).innerText(),draft.object);
     start=performance.now();
     await entry('Objet','VERSION A FICTIVE');await second.getByLabel('Objet',{exact:true}).fill('VERSION B FICTIVE');actions++;
     await click(btn('Enregistrer'));await page.getByText('Brouillon enregistré',{exact:true}).waitFor();
     const saved=await db(),winner=newRecord(saved);assert.equal(winner.id,draft.id);assert.equal(winner.object,'VERSION A FICTIVE');assert.deepEqual(saved.counters,baseline.counters);
     await second.getByRole('button',{name:'Enregistrer',exact:true}).click();actions++;
     await second.getByRole('status').filter({hasText:'Brouillon modifié(e) ou supprimé(e) dans une autre session.'}).waitFor();
     assert.equal(await second.getByRole('textbox',{name:'Objet',exact:true}).innerText(),'VERSION B FICTIVE');assert.deepEqual(await db(),saved);
     const file=id+'-r'+repeat+'-conflict.png',proof=await second.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});row.extraProof={file,sha256:sha(proof)};
     await page.reload();actions++;await home.waitFor();await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();
     await entry('Rechercher un document','CLIENT FICTIF PES');const result=page.locator('.history-row').filter({hasText:'CLIENT FICTIF PES'});await result.waitFor();assert.equal(await result.count(),1);await click(result);await headRx('Facture · Brouillon').waitFor();
     assert.equal(await page.getByRole('textbox',{name:'Objet',exact:true}).innerText(),'VERSION A FICTIVE');assert.deepEqual(await db(),saved);
     row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
     row.observed={sameDraft:true,firstSavePreserved:true,staleSaveRefused:true,secondInputPreserved:true,reloadExact:true,countersUnchanged:true};
    }finally{await second.close();}
   }else if(id==='PES-05.03'){

    await page.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
    const original=await raw();assert.equal(original.version,17);assert.ok(Object.keys(original.hashes).length>0);
    start=performance.now();
    await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}));
    await click(page.getByText('Sauvegardes et restauration',{exact:true}));await headRx('Sauvegarde locale').waitFor();
    await entry('Nouvelle phrase secrète',phrase);await entry('Confirmer la phrase secrète',phrase);
    const dl=page.waitForEvent('download');await click(btn('Créer la sauvegarde chiffrée V16'));const downloaded=await dl;
    assert.equal(downloaded.suggestedFilename(),'FACTEA-V16.factea');await page.getByText('Copie V16 chiffrée et vérifiée.',{exact:true}).waitFor();
    const bytes=await readFile(await downloaded.path()),sourceHash=sha(bytes);assert.ok(bytes.length>64);assert.deepEqual(await raw(),original);
    const altered=Buffer.from(bytes);altered[altered.length-1]^=1;assert.notEqual(sha(altered),sourceHash);
    const select=async(buffer)=>{actions++;await page.getByLabel('Choisir une sauvegarde V16',{exact:true}).setInputFiles({name:'fixture.factea',mimeType:'application/octet-stream',buffer});};
    const verify=async(secret)=>{await entry('Phrase secrète de la copie',secret);await click(btn('Déchiffrer et vérifier'));};
    const refused=async(buffer,secret)=>{await select(buffer);await verify(secret);await page.locator('.sc-v15-backup [role=alert]').filter({hasText:'Phrase secrète incorrecte ou sauvegarde altérée.'}).waitFor();assert.equal(await btn('Restaurer la sauvegarde V16').count(),0);assert.deepEqual(await raw(),original);};
    await refused(bytes,'wrong-secret-synthetic');await refused(altered,phrase);
    await select(bytes);await verify(phrase);await page.getByText('Copie V16 à confirmer',{exact:true}).waitFor();assert.equal(await btn('Restaurer la sauvegarde V16').isEnabled(),false);
    assert.deepEqual(await raw(),original);assert.equal(sha(bytes),sourceHash);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={wrongSecretRefused:true,tamperRefused:true,originalAuthenticates:true,restoreRequiresConfirmation:true,allStoreHashesUnchanged:true,originalSha256:sourceHash,alteredSha256:sha(altered),storeCount:Object.keys(original.hashes).length};
   }else if(id==='PES-08.01'){
    start=performance.now();await newInvoice();
    const before=await db();assert.deepEqual(before,baseline);
    let confirms=0;const confirm=async dialog=>{assert.match(dialog.message(),/Finaliser ce document/);confirms++;actions++;await dialog.accept();};page.on('dialog',confirm);
    try{actions+=2;await btn('Finaliser').dblclick();await page.getByRole('heading',{name:/^Facture · F-/}).waitFor();}finally{page.off('dialog',confirm);}
    assert.ok(confirms>=1);
    const finalized=await db(),doc=newRecord(finalized);assert.equal(doc.status,'FINALIZED');assert.match(doc.number,/^F-\d{4}-\d+$/);
    const [,year,sequence]=doc.number.match(/^F-(\d{4})-(\d+)$/),key='FACTURE:'+year;
    assert.equal(finalized.counters.filter(c=>c.key===key).length,1);assert.equal(finalized.counters.find(c=>c.key===key).last,(baseline.counters.find(c=>c.key===key)?.last??0)+1);assert.equal(Number(sequence),finalized.counters.find(c=>c.key===key).last);
    assert.deepEqual(finalized.counters.filter(c=>c.key!==key),baseline.counters.filter(c=>c.key!==key));
    assert.ok(baseline.documents.every(d=>d.number!==doc.number));
    actions++;await page.reload();await home.waitFor();await click(page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}));await headRx('Historique').waitFor();
    await entry('Rechercher un document',doc.number);const result=page.locator('.history-row').filter({hasText:doc.number});await result.waitFor();assert.equal(await result.count(),1);await click(result);
    await headRx('Facture · '+doc.number).waitFor();assert.equal(await btn('Finaliser').count(),0);assert.deepEqual(await db(),finalized);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={number:doc.number,oneFinalDocument:true,oneCounterIncrement:true,originalDocumentsPreserved:true,reloadNoDuplicate:true,finalizeUnavailableAfterReload:true,confirms};
   }else if(id==='PES-01.03'){
    start=performance.now();
    await click(page.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}));
    await click(page.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Facture',exact:true}));
    await entry('Client','CLIENT FICTIF PES');await entry('Objet','Remises et TVA multiples fictives');
    const line=number=>page.locator('[data-article-number="'+number+'"]');
    const numberField=async(number,label,value)=>{const field=line(number).getByLabel(label,{exact:true});actions++;await field.fill(value);await field.press('Tab');actions++;};
    await entry('Désignation 1','Article A fictif');
    await numberField(1,'Quantité','2');await numberField(1,'Prix HT','100');await numberField(1,'Remise %','10');
    await click(btn('+ Ajouter l’article 2'));await entry('Désignation 2','Article B fictif');
    await numberField(2,'Quantité','3');await numberField(2,'Prix HT','50');
    page.once('dialog',async dialog=>{assert.match(dialog.message(),/Appliquer TVA/);actions++;await dialog.dismiss();});
    await numberField(2,'TVA %','10');
    await entry('Remise globale %','10');
    assert.match(clean(await page.locator('.sticky-total').innerText()),/342,90/);
    await final();
    const snapshot=await db(),doc=newRecord(snapshot);
    assert.equal(doc.status,'FINALIZED');assert.match(doc.number,/^F-\d{4}-\d+$/);
    assert.equal(doc.globalDiscountPercent,10);
    assert.deepEqual(doc.lines.map(l=>[l.quantity,l.unitPriceHT,l.vatRate,l.discountPercent]),[[2,100,20,10],[3,50,10,0]]);
    const totals=clean(await page.locator('.totals').innerText());
    for(const amount of ['297,00','45,90','342,90'])assert.ok(totals.includes(amount),amount);
    const [,year,sequence]=doc.number.match(/^F-(\d{4})-(\d+)$/),key='FACTURE:'+year;
    assert.equal(snapshot.counters.find(c=>c.key===key).last,(baseline.counters.find(c=>c.key===key)?.last??0)+1);
    assert.equal(Number(sequence),snapshot.counters.find(c=>c.key===key).last);
    assert.ok(baseline.documents.every(d=>d.number!==doc.number));
    await click(btn('PDF / Partager'));await headRx('PDF · V1').waitFor();
    await page.locator('canvas[data-ready="true"]').waitFor();
    await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    const download=page.waitForEvent('download');await page.getByRole('link',{name:'Télécharger PDF',exact:true}).click();
    const pdf=await download,file=id+'-r'+repeat+'.pdf';await pdf.saveAs(join(out,file));
    const body=clean(execFileSync('pdftotext',['-layout',join(out,file),'-'],{encoding:'utf8'}));
    for(const amount of [297,45.9,342.9])assert.ok(body.includes(moneyFmt(amount)),String(amount));
    assert.ok(body.includes(doc.number));row.pdf={file,sha256:sha(await readFile(join(out,file)))};
    row.observed={ht:297,tva:45.9,ttc:342.9,number:doc.number,lines:[[2,100,20,10],[3,50,10,0]],globalDiscount:10};
   }else if(id==='PES-05.01'){
    row.offlineDiagnostic={phase:'warm-controlled-reload',originDenied:0};
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
    // Establish a navigation actually controlled by the installed worker before cutting network.
    await page.reload();await home.waitFor();
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
    assert.deepEqual(await db(),baseline);
    const precache=JSON.parse(manifest.toString('utf8'));
    const checked=await page.evaluate(async m=>{
     if(!(await caches.keys()).includes(m.cache))throw Error('Expected cache absent');
     const cache=await caches.open(m.cache);
     for(const entry of m.manifest){const response=await cache.match(entry.url);if(!response)throw Error('Missing '+entry.url);
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
      if(digest!==entry.sha256)throw Error('Bad cache '+entry.url);}
     return m.manifest.length;
    },precache);
    assert.equal(checked,precache.manifest.length);row.offlineDiagnostic.cachedFiles=checked;
    row.offlineDiagnostic.phase='offline-edit';
    const documents=()=>page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true});
    deniedRequests=0;originUnavailable=true;start=performance.now();
    await context.setOffline(true);
    try{
     await newInvoice();await click(btn('Enregistrer'));await page.getByText('Brouillon enregistré',{exact:true}).waitFor();
     const initial=await db(),draft=newRecord(initial);assert.equal(draft.status,'DRAFT');assert.equal(draft.number,'');
     await entry('Objet','Vente fictive modifiée hors ligne');await click(btn('Enregistrer'));
     await page.getByText('Brouillon enregistré',{exact:true}).waitFor();
     const modified=await db(),changed=newRecord(modified);
     assert.equal(changed.id,draft.id);assert.equal(changed.object,'Vente fictive modifiée hors ligne');assert.equal(changed.status,'DRAFT');assert.equal(changed.number,'');
     assert.deepEqual(modified.counters,baseline.counters);
     row.offlineDiagnostic.savedBeforeReload=true;row.offlineDiagnostic.navigatorOnline=await page.evaluate(()=>navigator.onLine);
     row.offlineDiagnostic.phase='offline-reload';
     let offlineError;
     try{await page.reload({waitUntil:'domcontentloaded'});actions++;await home.waitFor();}
     catch(error){
      offlineError=error;row.offlineDiagnostic.emulationError=String(error);
      await page.screenshot({path:join(out,id+'-r'+repeat+'-offline-error.png')}).catch(()=>{});
      // Full independent origin-outage route below; emulation failure remains recorded and is not waived.
      await context.setOffline(false);
      try{await page.reload({waitUntil:'domcontentloaded'});await home.waitFor();
       assert.deepEqual(await db(),modified);
       row.offlineDiagnostic.originOutageRecovered=true;
      }catch(diagnostic){row.offlineDiagnostic.originOutageError=String(diagnostic);}
      if(!row.offlineDiagnostic.originOutageRecovered)throw offlineError;
     }
     // Prove uncached origin traffic cannot be served, even if browser emulation is off.
     const beforeProbe=deniedRequests;
     await assert.rejects(fetch(origin+'/__pes-unavailable?repeat='+repeat,{signal:AbortSignal.timeout(5000)}));
     assert.ok(deniedRequests>beforeProbe);row.offlineDiagnostic.originProbeDenied=true;
     row.offlineDiagnostic.phase='offline-reopen';
     await click(documents());await headRx('Historique').waitFor();
     await entry('Rechercher un document','CLIENT FICTIF PES');
     const result=page.locator('.history-row').filter({hasText:'CLIENT FICTIF PES'});await result.waitFor({state:'visible'});assert.equal(await result.count(),1);await click(result);
     await headRx('Facture · Brouillon').waitFor();
     assert.equal(await page.getByRole('textbox',{name:'Objet',exact:true}).innerText(),'Vente fictive modifiée hors ligne');
     assert.deepEqual(await db(),modified);assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
     row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
     row.observed={draftPreserved:true,modifiedObjectPreserved:true,countersUnchanged:true,priorDocumentsPreserved:true,offlineReload:true,ttc:3600};
     row.offlineDiagnostic.fullOriginOutageJourney=true;
     // Classify an independently reproduced harness limitation, never grant product PASS.
     if(offlineError){
      const signature='WebKit encountered an internal error';
      const control=evidence.offlineControl;
      const reproduced=engine==='webkit'&&String(offlineError).includes(signature)&&control.length===3&&control.every(c=>c.cacheVerified===true&&c.emulatedReload==='FAIL'&&c.emulationError?.includes(signature)&&c.originOutageReload==='PASS'&&c.deniedRequests>0&&!c.failure);
      if(!reproduced)throw offlineError;
      environmentBlocked=true;
      row.failure=String(offlineError);
      row.offlineDiagnostic.independentControlReproduced=true;
     }
    }finally{row.offlineDiagnostic.originDenied=deniedRequests;originUnavailable=false;await context.setOffline(false);}
   }else if(id==='PES-07.02'){
    const target=page.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true});
    await target.waitFor();start=performance.now();await click(target);await headRx('Historique').waitFor();
    const search=page.getByRole('textbox',{name:'Rechercher un document',exact:true}).or(page.getByRole('searchbox',{name:'Rechercher un document',exact:true}));
    await search.waitFor();assert.ok(await search.isEnabled());
    await page.locator('.history-row').first().waitFor();
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    assert.deepEqual(await db(),baseline);row.observed={historyInteractive:true,documentsPresent:true,dbUnchanged:true};
   }else if(id==='PES-01.01') {
    start=performance.now();
    await newInvoice();await final();const snapshot=await db(),doc=newRecord(snapshot);
    assert.match(doc.number,/^F-\d{4}-\d+$/);assert.equal(doc.status,'FINALIZED');
    assert.equal(doc.lines[0].quantity,20);assert.equal(doc.lines[0].unitPriceHT,150);assert.equal(doc.lines[0].vatRate,20);
    const [,year,sequence]=doc.number.match(/^F-(\d{4})-(\d+)$/);
    const counterKey='FACTURE:'+year;
    assert.equal(snapshot.counters.filter(c=>c.key===counterKey).length,1);
    assert.equal(snapshot.counters.find(c=>c.key===counterKey).last,(baseline.counters.find(c=>c.key===counterKey)?.last??0)+1);
    assert.equal(Number(sequence),snapshot.counters.find(c=>c.key===counterKey).last);
    assert.ok(baseline.documents.every(d=>d.number!==doc.number));
    assert.match(clean(await page.locator('.sticky-total').innerText()),/3 600,00/);
    await click(btn('PDF / Partager'));await headRx('PDF · V1').waitFor();
    await page.locator('canvas[data-ready="true"]').waitFor();
    await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    const download=page.waitForEvent('download');await page.getByRole('link',{name:'Télécharger PDF',exact:true}).click();
    const pdf=await download; const file=id+'-r'+repeat+'.pdf'; await pdf.saveAs(join(out,file));
    const body=clean(execFileSync('pdftotext',['-layout',join(out,file),'-'],{encoding:'utf8'}));
    for(const amount of [3000,600,3600]) assert.match(body,new RegExp('(?:^|[^\\d])'+moneyFmt(amount).replace(/ /g,'[ .]?')+'(?:[^\\d]|$)','m'));
    assert.ok(body.includes(doc.number));
    row.observed={ht:3000,tva:600,ttc:3600,number:doc.number};
    row.pdf={file,sha256:sha(await readFile(join(out,file)))};
   }else {
    await newInvoice();await final();
    const finalized=newRecord(await db());assert.equal(finalized.status,'FINALIZED');assert.deepEqual(finalized.payments,[]);
    // The heading can change before finalize's async refresh and unlock complete.
    // The always-rendered PDF action is bound to busy both before and after payment.
    // Cancellation intentionally disappears once a payment exists; never use it as readiness.
    await page.getByRole('status').filter({hasText:'Finalisé · '+finalized.number}).waitFor();
    const editorReady=async()=>{const pdf=page.locator('.view-editor').getByRole('button',{name:'PDF / Partager',exact:true});await pdf.waitFor({state:'visible'});assert.equal(await pdf.count(),1,'stable finalized PDF action');await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.view-editor button')].filter(x=>x.textContent.trim()==='PDF / Partager');return b.length===1&&!b[0].disabled});};
    await editorReady();actions=0;
    const enf=page.getByRole('region',{name:'Encaissements'});const log=()=>enf.locator('.payment-row').count();
    const pay=async amount=>{const open=enf.getByRole('button',{name:'Ajouter un paiement',exact:true});assert.equal(await open.getAttribute('aria-expanded'),'false');await click(open);await enf.getByRole('button',{name:'Fermer la saisie',exact:true}).waitFor();await entry('Montant du paiement',String(amount));await click(btn('Enregistrer le paiement'));};
    const balance=async amount=>{assert.ok(clean(await enf.locator('.payment-summary div').nth(1).innerText()).includes(moneyFmt(amount)));};
    start=performance.now();
    await pay(1200);await page.getByText('Paiement enregistré',{exact:true}).waitFor();await balance(2400);assert.equal(await log(),1);
    assert.equal(await page.locator('.view-editor button').filter({hasText:/^Annuler le document$/}).count(),0,'paid invoice must not expose cancellation');
    await editorReady();const beforeOverpay=await db();assert.deepEqual(newRecord(beforeOverpay).payments.map(p=>p.amount),[1200]);await pay(2401);
    
    const error=page.getByRole('status').filter({hasText:'Paiement supérieur au reste dû'});await error.first().waitFor({timeout:5000});assert.deepEqual(await db(),beforeOverpay);
    await entry('Montant du paiement','2400');await click(btn('Enregistrer le paiement'));await page.getByText('Paiement enregistré',{exact:true}).waitFor();await balance(0);assert.equal(await log(),2);
    const after=await db();assert.deepEqual(newRecord(after).payments.map(p=>p.amount),[1200,2400]);assert.equal(await btn('Ajouter un paiement').count(),0);
    row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;
    row.observed={invoice:3600,firstBalance:2400,finalBalance:0,paid:3600,overpayRefused:true};
   }
   if(!row.screenshot)await shot();assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);row.status=environmentBlocked?'BLOCKED_ENVIRONMENT':'PASS';
  }catch(error){row.failure=String(error);row.failureStack=error instanceof Error?error.stack:undefined;if(start===undefined)row.status='BLOCKED_SETUP';if(start!==undefined&&row.seconds===undefined){row.seconds=Number(((performance.now()-start)/1000).toFixed(3));row.actions=actions;}await shot().catch(()=>{});}
  finally{servedRoot=root;originUnavailable=false;row.targets={seconds:budget,actions:actionBudget};console.log('PES_ROW '+JSON.stringify({id,repeat,engine,status:row.status,seconds:row.seconds,failure:row.failure,offlineDiagnostic:row.offlineDiagnostic}));await context.close();}
 }
}finally{await writeFile(join(out,'report.json'),JSON.stringify(evidence,null,2)+'\n');await browser?.close();await transactionLab?.close();if(server.listening)await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true});}
if(evidence.runs.some(r=>r.status!=='PASS'&&r.status!=='BLOCKED_ENVIRONMENT'&&r.status!=='PARTIAL'))process.exitCode=1;
