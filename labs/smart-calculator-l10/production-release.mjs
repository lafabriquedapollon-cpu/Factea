// Synthetic data only, actual production entrypoints, same-origin transition.
// The real production URL is never contacted; its source is checked out and built locally.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {resolve,sep,extname} from 'node:path';
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises';
import {defaultCompany,newDocument} from '../../src/domain/documents.ts';
import {captureIssuer} from '../../src/domain/issuer.ts';
import {decryptSimulationBackup} from '../../src/data/encryptedBackup.ts';
import {parseArchiveBackup} from '../../src/data/archiveBackup.ts';
const engine=process.argv[2],origin='http://127.0.0.1:4193',name='facture-pwa-production-r9',out='sc-production-release/'+engine,old=resolve(process.env.SC_OLD_BUILD),next=resolve(process.env.SC_NEW_BUILD);
const previous=process.env.SC_PREVIOUS_SC_BUILD?resolve(process.env.SC_PREVIOUS_SC_BUILD):null;
assert.ok(['chromium','webkit'].includes(engine));const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.map(h=>[h.key,h.value]));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
let root=old,unavailable=false,browser,wrongServer;const results=[];await mkdir(out,{recursive:true});
const serve=async(req,res)=>{try{if(unavailable){res.writeHead(503);res.end();return;}if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}const u=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+sep)||!(await stat(p)).isFile()){res.writeHead(404);res.end();return;}const bytes=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);}catch{res.writeHead(404);res.end();}};
const server=createServer(serve);const listen=(s,port)=>new Promise((ok,bad)=>{s.once('error',bad);s.listen(port,'127.0.0.1',ok)});
const raw=page=>page.evaluate(async name=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{const stores=Array.from(db.objectStoreNames).sort(),rows=await new Promise((ok,bad)=>{const tx=db.transaction(stores,'readonly'),r={};for(const n of stores){const s=tx.objectStore(n);r[n]=[s.getAllKeys(),s.getAll()]}tx.oncomplete=()=>ok(Object.fromEntries(stores.map(n=>[n,r[n].map(q=>q.result)])));tx.onabort=()=>bad(tx.error)});return {version:db.version,stores,rows:JSON.parse(JSON.stringify(rows,(_k,v)=>v instanceof Uint8Array?{bytes:Array.from(v)}:v instanceof ArrayBuffer?{bytes:Array.from(new Uint8Array(v))}:v))};}finally{db.close()}},name);
const version=page=>page.evaluate(async n=>(await indexedDB.databases()).find(x=>x.name===n)?.version??null,name);
const cache=async(page,label)=>{const m=JSON.parse(await readFile(resolve(label,'precache.json'),'utf8'));const result=await page.evaluate(async m=>{const c=await caches.open(m.cache);for(const f of m.manifest){const r=await c.match(f.url);if(!r)throw Error('Cache absent '+f.url);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==f.sha256)throw Error('Hash '+f.url);}return m.manifest.length;},m);assert.equal(result,m.manifest.length);return result;};
const pass='synthetic-production-release';
try{
 await listen(server,4193);browser=await pw[engine].launch();
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
  root=old;const ctx=await browser.newContext({viewport,acceptDownloads:true}),page=await ctx.newPage(),errors=[],external=[],shots=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.method()))external.push(r.method()+' '+r.url())});
  const btn=n=>page.getByRole('button',{name:n,exact:true}),click=n=>btn(n).click(),heading=n=>page.getByRole('heading',{name:n,exact:true}).waitFor();
  const cap=async stage=>{const g=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(g.documentWidth<=g.width+1,stage+' overflow');await page.screenshot({path:out+'/'+view+'-'+stage+'.png',fullPage:true,animations:'disabled'});shots.push({stage,...g})};
  const download=async(action,file,expectedName)=>{const e=page.waitForEvent('download');await action();const d=await e;if(expectedName)assert.equal(d.suggestedFilename(),expectedName);await d.saveAs(out+'/'+view+'-'+file);return readFile(out+'/'+view+'-'+file)};
  try{
   const now=new Date(),year=now.getFullYear(),company={...defaultCompany(year),name:'FACTEA FICTIF',address:'Recette locale',onboardingCompleted:true},d={...newDocument('FACTURE',20,'',now),id:'prod-migration-fixture',number:'F-'+year+'-001',status:'FINALIZED',finalizedAt:now.toISOString(),client:'CLIENT FICTIF',object:'Historique synthétique',issuerSnapshot:captureIssuer(company),lines:[{id:'prod-fixture-line',designation:'TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]};
   const fixture={version:3,company,documents:[d],clients:[],catalog:[],counters:[{key:'FACTURE:'+year,last:1}],exportedAt:now.toISOString()};
   await page.goto(origin+'/');await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});await cache(page,old);
   await page.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await page.getByRole('checkbox').check();await click('Récupérer et ouvrir FACTEA');await heading('Tableau de bord');assert.equal(await version(page),15);
   await click('＋ Créer un document');await page.getByRole('dialog',{name:'Nouveau document'}).getByRole('button',{name:'Facture',exact:true}).click();await page.getByLabel('Client',{exact:true}).fill('ARCHIVE FICTIVE');await page.getByLabel('Objet',{exact:true}).fill('PDF synthétique');await page.getByRole('textbox',{name:'Désignation 1',exact:true}).fill('TEST');await page.getByRole('textbox',{name:'Prix HT',exact:true}).fill('100');page.once('dialog',d=>d.accept());await click('Finaliser');await page.getByRole('status').filter({hasText:/Finalisé ·/}).waitFor();await click('PDF / Partager');await heading('PDF · V1');await page.locator('canvas[data-ready=true]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
   const archivedNumber=await page.locator('.pdf-heading small').textContent();
   const pdf=await download(()=>page.getByRole('link',{name:'Télécharger PDF',exact:true}).click(),'old.pdf',archivedNumber+'-V1-archive.pdf'),before=await raw(page);assert.equal(before.version,15);assert.equal(before.stores.length,6);assert.equal(before.rows.documents[1].length,2);assert.equal(before.rows.pdfArchives[1].length,1);assert.deepEqual(pdf,Buffer.from(before.rows.pdfArchives[1][0].bytes.bytes));
   const checkPdfNames=async(phase,expected,state)=>{
    for(const [number,suffix] of [[d.number,expected],[archivedNumber,'archive']]){
     await page.reload();await heading('Tableau de bord');await click('Documents');await heading('Historique');await click('Tous');await page.getByLabel('Rechercher un document').fill(number);
     await page.locator('.history-row').filter({hasText:number}).click();await click('PDF / Partager');await heading('PDF · V1');await page.locator('canvas[data-ready=true]').waitFor();
     if(suffix==='archive')await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
     else await page.getByText('Reconstruction historique : PDF exact et modèle original inconnus.',{exact:true}).waitFor();
     const expectedName=number+'-V1-'+suffix+'.pdf',bytes=await download(()=>page.getByRole('link',{name:'Télécharger PDF',exact:true}).click(),phase+'-'+suffix+'.pdf',expectedName);
     assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
     if(suffix==='archive')assert.deepEqual(bytes,pdf);
     await page.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__pdfNameProof={name:data.files[0].name,bytes:Array.from(new Uint8Array(await data.files[0].arrayBuffer()))}}});});
     await click('Partager PDF + texte');await page.getByText('Partage demandé au système.',{exact:true}).waitFor();
     const shared=await page.evaluate(()=>window.__pdfNameProof);assert.equal(shared.name,expectedName);assert.deepEqual(Buffer.from(shared.bytes),bytes);
     await cap(phase+'-pdf-'+suffix);assert.deepEqual(await raw(page),state,'PDF naming changed database');
    }
    await page.reload();await heading('Tableau de bord');
   };
   if(process.env.SC_PDF_NAMING_PROOF==='1')await checkPdfNames('BEFORE','reconstruction',before);
   await page.reload();await heading('Tableau de bord');await click('Assistant FACTEA');await heading('Assistant FACTEA');assert.equal(await page.getByRole('button',{name:/Smart Calculator/}).count(),0);await cap('BEFORE-assistant');
   await page.evaluate(()=>{const old=navigator.serviceWorker.controller;window.__oldController=old;});root=previous??next;await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration('/');await r.update()});await page.waitForFunction(()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller!==window.__oldController,{},{timeout:30000});await cache(page,root);await page.reload();await heading('Sécuriser votre historique');await btn('Exporter la copie chiffrée').waitFor();assert.deepEqual(await raw(page),before);await cap('migration');
   await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const pre=await download(()=>click('Exporter la copie chiffrée'),'before-db15.factea');
   const select=async bytes=>{await page.getByLabel('Sélectionner la copie enregistrée').setInputFiles({name:'migration.factea',mimeType:'application/octet-stream',buffer:bytes});await page.getByLabel('Phrase secrète de la copie').waitFor();assert.ok(await btn('Vérifier et migrer').isDisabled());};
   const attempt=async secret=>{await page.getByLabel('Phrase secrète de la copie').fill(secret);await page.getByRole('checkbox').check();await click('Vérifier et migrer')};
   await select(pre);await attempt('wrong');await page.getByRole('alert').waitFor();assert.deepEqual(await raw(page),before);
   const bad=Buffer.from(pre);bad[bad.length-1]^=1;await select(bad);await attempt(pass);await page.getByRole('alert').waitFor();assert.deepEqual(await raw(page),before);
   await select(pre);await attempt(pass);await heading('Tableau de bord');const migrated=await raw(page);assert.equal(migrated.version,16);assert.equal(migrated.stores.length,7);for(const n of before.stores)assert.deepEqual(migrated.rows[n],before.rows[n],n+' changed');await cap('AFTER-dashboard');
   await click('Assistant FACTEA');await heading('Assistant FACTEA');await cap('AFTER-assistant');await click('Smart Calculator · simulation');await heading('Choisir un modèle');if(view==='mobile')await click('Ouvrir l’exemple Import et distribution');else await page.locator('.sc-library').getByRole('button',{name:'Import et distribution',exact:true}).click();await heading('Données du scénario');
   await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'560,00 MAD');assert.deepEqual(await raw(page),migrated);
   await click('Modifier et recalculer');await click('Créer un brouillon local');await page.locator('[data-sc-store-status]').filter({hasText:'Brouillon sauvegardé'}).waitFor();await page.getByLabel('Prix central HT / kg',{exact:true}).fill('240');await page.waitForFunction(async n=>{const db=await new Promise((ok,bad)=>{const q=indexedDB.open(n);q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{return await new Promise((ok,bad)=>{const q=db.transaction('smartCalculations').objectStore('smartCalculations').get('registry-v1');q.onsuccess=()=>ok(q.result.simulations[0].draft.price==='240');q.onerror=()=>bad(q.error)})}finally{db.close()}},name);
   await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');await click('Enregistrer et valider');await page.locator('[data-sc-store-status]').filter({hasText:'Simulation validée et sauvegardée'}).waitFor();await cap('saved');let saved=await raw(page);for(const n of before.stores)assert.deepEqual(saved.rows[n],before.rows[n]);let sim=saved.rows.smartCalculations[1][0].simulations[0];assert.equal(sim.versions.length,1);
   if(previous){
    // Existing commercial DB16, before and after actual service-worker replacement.
    assert.equal(Object.hasOwn(sim.draft,'calendar'),false);const legacy=structuredClone(sim.versions[0]),legacyState=structuredClone(saved);
    await click('Modifier et recalculer');await cap('BEFORE-calendar');
    await page.evaluate(()=>{window.__oldController=navigator.serviceWorker.controller;});root=next;
    await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration('/');await r.update()});
    await page.waitForFunction(()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller!==window.__oldController,{},{timeout:30000});await cache(page,next);
    await page.reload();await heading('Tableau de bord');assert.deepEqual(await raw(page),legacyState);
    await click('Assistant FACTEA');await click('Smart Calculator · simulation');await page.locator('[data-sc-resume-id="'+sim.id+'"]').click();
    assert.deepEqual(await raw(page),legacyState);await cap('AFTER-calendar');
    await click('Revoir les hypothèses');await page.getByRole('alert').filter({hasText:'Confirmez ou modifiez les dates historiques'}).waitFor();assert.deepEqual(await raw(page),legacyState);
    await cap('AFTER-historical-dates');
    await page.getByLabel('Encaissement client',{exact:true}).fill('2026-12-01');
    await click('Enregistrer maintenant');await page.locator('[data-sc-store-status]').filter({hasText:'Brouillon sauvegardé'}).waitFor();
    await click('Revoir les hypothèses');await cap('AFTER-dated-review');await page.getByRole('checkbox').check();await click('Calculer et comparer');
    assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');assert.equal(await page.locator('[data-sc-peak]:visible').textContent(),'0,00 MAD');
    await click('Enregistrer et valider');await page.locator('[data-sc-store-status]').filter({hasText:'Simulation validée et sauvegardée'}).waitFor();
    saved=await raw(page);sim=saved.rows.smartCalculations[1][0].simulations[0];assert.equal(sim.versions.length,2);assert.deepEqual(sim.versions[0],legacy);assert.equal(sim.draft.calendar.dates.sale,'2026-12-01');for(const n of before.stores)assert.deepEqual(saved.rows[n],before.rows[n]);await cap('AFTER-calendar-saved');
   }
   await page.reload();await heading('Tableau de bord');await click('Assistant FACTEA');await click('Smart Calculator · simulation');await page.locator('[data-sc-resume-id="'+sim.id+'"]').click();assert.equal(await page.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'240');if(previous)assert.equal(await page.getByLabel('Encaissement client',{exact:true}).inputValue(),'2026-12-01');assert.deepEqual(await raw(page),saved);
   if(process.env.SC_PDF_NAMING_PROOF==='1')await checkPdfNames('AFTER','copie-generee',saved);
   await page.reload();await heading('Tableau de bord');await click('Réglages');await page.getByText('Sauvegardes et restauration',{exact:true}).click();await heading('Sauvegarde locale');await click('Exporter une copie chiffrée');await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const full=await download(()=>click('Créer la sauvegarde chiffrée'),'full-v15.factea');await page.getByText('Copie chiffrée V15 créée et déchiffrement vérifié.',{exact:true}).waitFor();assert.deepEqual(await raw(page),saved);
   const rescue=await ctx.newPage();rescue.on('pageerror',e=>errors.push(String(e)));await rescue.addInitScript(()=>{const tx=IDBDatabase.prototype.transaction;window.__writes=[];IDBDatabase.prototype.transaction=function(n,m,...args){if(m&&m!=='readonly'){window.__writes.push(m);throw Error('Rescue write refused')}return tx.call(this,n,m,...args)};const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(n,...args){if(args.length){window.__writes.push('versioned open');throw Error('Rescue upgrade refused')}return open.call(this,n,...args)};for(const method of ['add','put','clear','delete'])IDBObjectStore.prototype[method]=function(){window.__writes.push(method);throw Error('Rescue mutation refused')}});
   await rescue.goto(origin+'/secours.html');await rescue.getByRole('heading',{name:'Récupérer une copie',exact:true}).waitFor();await rescue.getByText('PDF archivés : 1',{exact:true}).waitFor();await rescue.getByLabel('Choisir une copie V15').setInputFiles({name:'copy.factea',mimeType:'application/octet-stream',buffer:full});await rescue.getByLabel('Phrase secrète de la copie').fill(pass);await rescue.getByRole('button',{name:'Vérifier la copie',exact:true}).click();await rescue.getByText('Copie V15 authentifiée : 1 simulation(s), 1 PDF archivé(s). Aucune restauration effectuée.',{exact:true}).waitFor();assert.deepEqual(await rescue.evaluate(()=>window.__writes),[]);await rescue.screenshot({path:out+'/'+view+'-rescue.png',fullPage:true,animations:'disabled'});await rescue.close();assert.deepEqual(await raw(page),saved);
   // Fresh recovery from actual exported file, on a distinct empty profile.
   const fresh=await browser.newContext({viewport}),fp=await fresh.newPage();await fp.goto(origin+'/');await fp.getByLabel('Choisir une copie V15').setInputFiles({name:'full.factea',mimeType:'application/octet-stream',buffer:full});await fp.getByLabel('Phrase secrète de la copie').fill(pass);await fp.getByRole('button',{name:'Vérifier la copie V15',exact:true}).click();await fp.getByText('PDF archivés : 1 · Simulations : 1',{exact:true}).waitFor();await fp.getByRole('checkbox').check();await fp.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();await fp.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();const restored=await raw(fp);assert.deepEqual(restored.rows.documents,saved.rows.documents);// The authenticated V15 wire normalizes baseline counters. The original migrated database
   // must remain byte-for-byte unchanged; only a fresh restore may materialize the missing
   // canonical zero PROFORMA baseline. Compare the actual decrypted file and every old counter.
   const verifiedCopy=await decryptSimulationBackup(new Uint8Array(full),pass),decoded=await parseArchiveBackup(verifiedCopy.archive);
   const ordered=xs=>[...xs].sort((a,b)=>a.key.localeCompare(b.key));
   const sourceCounters=saved.rows.counters[1],fileCounters=ordered(decoded.base.base.counters),restoredCounters=restored.rows.counters[1];
   assert.deepEqual(ordered(restoredCounters),fileCounters,'restored counters differ from authenticated V15');
   const byKey=new Map(fileCounters.map(c=>[c.key,c]));
   for(const c of sourceCounters)assert.deepEqual(byKey.get(c.key),c,'existing counter changed '+c.key);
   const addedCounters=fileCounters.filter(c=>!sourceCounters.some(x=>x.key===c.key));
   assert.deepEqual(addedCounters,[{key:'PROFORMA:'+decoded.base.base.company.numberingBaseline.year,last:0}],'unexpected baseline materialization');
   assert.equal(restored.rows.counters[0].length,fileCounters.length);
   assert.deepEqual(restored.rows.counters[0],[...fileCounters.map(c=>c.key)].sort());
   assert.deepEqual(await raw(page),saved,'original source mutated during fresh recovery');assert.deepEqual(restored.rows.pdfArchives,saved.rows.pdfArchives);assert.deepEqual(restored.rows.smartCalculations,saved.rows.smartCalculations);assert.deepEqual(await fp.evaluate(async()=> (await indexedDB.databases()).map(x=>x.name).sort()),[name]);await fresh.close();
   assert.deepEqual(await page.evaluate(async()=> (await indexedDB.databases()).map(x=>x.name).sort()),[name]);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);results.push({view,status:'PASS',db15StoresPreserved:6,db16:16,wrongPassword:true,tamper:true,persistent:true,rescueReadOnly:true,freshRestore:true,calendarUpgrade:!!previous,pdfNaming:process.env.SC_PDF_NAMING_PROOF==='1',normalizedCounter:'PROFORMA baseline 0 only; all prior counters exact',swTransition:true,pdfSha:createHash('sha256').update(pdf).digest('hex'),shots});
  }catch(e){results.push({view,status:'FAIL',error:String(e),errors,external,shots});await page.screenshot({path:out+'/'+view+'-failure.png',fullPage:true,timeout:5000}).catch(()=>{});throw e;}finally{await ctx.close();}
 }
 root=next;wrongServer=createServer(serve);await listen(wrongServer,4194);const wrong=await browser.newContext(),p=await wrong.newPage();await p.goto('http://127.0.0.1:4194/');await p.getByRole('heading',{name:'Origine FACTEA non autorisée'}).waitFor();assert.deepEqual(await p.evaluate(()=>indexedDB.databases()),[]);await p.goto('http://127.0.0.1:4194/secours.html');await p.getByText('Origine FACTEA non autorisée. Aucune donnée ouverte.',{exact:true}).waitFor();assert.deepEqual(await p.evaluate(()=>indexedDB.databases()),[]);await wrong.close();
}finally{await writeFile(out+'/report.json',JSON.stringify({engine,results},null,2));console.log('SC_PRODUCTION_RELEASE_REPORT '+JSON.stringify({engine,results}));if(browser)await browser.close();if(wrongServer?.listening)await new Promise(ok=>wrongServer.close(ok));if(server.listening)await new Promise(ok=>server.close(ok));}
assert.equal(results.length,2);assert.ok(results.every(x=>x.status==='PASS'));
