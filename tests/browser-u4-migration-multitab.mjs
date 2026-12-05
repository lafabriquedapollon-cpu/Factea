import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],out=process.env.PROOF,{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert(['chromium','webkit'].includes(engine));assert(out);
const origin='http://127.0.0.1:18788',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18788','--strictPort'],{stdio:'inherit'});let browser;
const checks=[];
const check=async(label,fn)=>{await fn();checks.push(label);console.log('U4C_MULTITAB_CHECK PASS '+label)};
const refused=(r,pattern)=>{assert.equal(r.ok,false,JSON.stringify(r));assert.match(r.error,pattern)};
const run=(page,method,arg)=>page.evaluate(({method,arg})=>window.lab[method](arg),{method,arg});
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite unavailable');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();
 const context=await browser.newContext();
 await context.route(origin+'/migration.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated multi-tab migration</title>'}));
 const boot=async()=>{
  const p=await context.newPage();await p.goto(origin+'/migration.html');
  await p.evaluate(async()=>{
   const D=await import('/src/domain/documents.ts'),R=await import('/src/data/repository.ts'),L=await import('/src/data/release.ts'),V=await import('/src/data/documentVersionRepository.ts'),B=await import('/src/data/backup.ts'),A=await import('/src/data/archiveBackup.ts'),X=await import('/src/data/archiveRepository.ts'),S=await import('/src/data/reviewedRecord.ts'),{ArchiveLabRepository}=await import('/src/data/archiveLabRepository.ts');
   const name='factea-docu-lab-u3c-multitab',old=new R.Repository(name),mid=new V.DocumentVersionLabRepository(name),repo=new ArchiveLabRepository(name);
   const attempt=async fn=>{try{return {ok:true,value:await fn()}}catch(e){return {ok:false,error:String(e)}}};
   const rawOpen=v=>new Promise((resolve,reject)=>{const q=indexedDB.open(name,v);q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('Raw barrier blocked'))});
   const raw=async v=>{const db=await rawOpen(v);try{return await new Promise((resolve,reject)=>{const names=Array.from(db.objectStoreNames),tx=db.transaction(names,'readonly'),data={};for(const n of names){const store=tx.objectStore(n),k=store.getAllKeys(),a=store.getAll();data[n]={};k.onsuccess=()=>data[n].keys=k.result;a.onsuccess=()=>data[n].values=a.result}tx.oncomplete=()=>resolve(data);tx.onabort=()=>reject(tx.error)})}finally{db.close()}};
   const draft=tag=>({...D.newDocument('FACTURE',20),client:'TEST MIGRATION '+tag,object:'Synthetic',lines:[{id:crypto.randomUUID(),designation:'Test item',unit:'Piece',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
   let holder,cooperative,seenVersionChange=0,reviewedCompany;
   window.lab={
    init:async()=>{const company={...D.defaultCompany(),name:'DEMO MIGRATION',address:'Rabat',onboardingCompleted:true};await L.initializeRelease(B.parseBackup({version:3,company,documents:[],clients:[],catalog:[],counters:[]}),old);reviewedCompany=await old.company();return old.finalize(draft('BASE'),reviewedCompany)},
    raw,version:async()=> (await indexedDB.databases()).find(d=>d.name===name)?.version,
    hold:async v=>{holder=await rawOpen(v);holder.onversionchange=()=>{};return holder.version},
    release:()=>{holder.close();holder=undefined},
    cooperate:async()=>{cooperative=await old.open();const original=cooperative.onversionchange;cooperative.onversionchange=e=>{seenVersionChange++;original?.call(cooperative,e)};return cooperative.version},
    seen:()=>seenVersionChange,
    migrate14:()=>attempt(async()=>{const db=await mid.open();db.close();return 14}),
    migrate15:()=>attempt(async()=>{await X.migrateArchiveLab(name);return 15}),
    oldWrite:()=>attempt(()=>old.finalize(draft('OLD'),reviewedCompany)),
    midWrite:async()=>attempt(()=>mid.finalize(draft('MID'),reviewedCompany)),
    ready:()=>X.archiveLabReady(name),
    issue:tag=>attempt(async()=>repo.finalize(draft(tag),await repo.company())),
    list:()=>repo.listDocuments(),
    archive:async id=>{const w=await repo.readVersions(),d=w.documents.find(x=>x.id===id),e=w.versions.native.find(c=>c.documentId===id).entries[0];const row=await X.archiveLabVersion(name,id,1,S.recordSnapshot(e),S.recordSnapshot(d));return {sha:row.sha,bytes:Array.from(row.bytes),version:e.version}},
    content:async()=>A.archiveWireContent(await X.exportArchiveLab(name)),
    captureCompany:async()=>{reviewedCompany=await mid.company();return true}
   };
  });
  return p;
 };
 let oldTab=await boot(),newTab=await boot();
 const initial=await run(oldTab,'init'),base13=await run(oldTab,'raw',13);
 await check('DB13 held by old tab: blocked upgrade rejects and delayed request aborts',async()=>{
  assert.equal(await run(oldTab,'hold',13),13);
  refused(await run(newTab,'migrate14'),/bloquée/i);
  await run(oldTab,'release');
  assert.deepEqual(await run(newTab,'raw',13),base13);
  assert.equal(await run(newTab,'version'),13);
 });
 await check('Cooperative DB13 connection closes on versionchange; committed data retained',async()=>{
  assert.equal(await run(oldTab,'cooperate'),13);
  assert.equal((await run(newTab,'migrate14')).ok,true);
  assert.equal(await run(oldTab,'seen'),1);
  const next=await run(newTab,'raw',14),s=next.settings,i=s.keys.indexOf('document-versions-v1');
  assert(i>=0);assert.deepEqual(s.values[i],{schema:1,native:[],continuations:[]});
  s.keys.splice(i,1);s.values.splice(i,1);assert.deepEqual(next,base13);
  refused(await run(oldTab,'oldWrite'),/version/i);
 });
 const base14=await run(newTab,'raw',14);
 await check('Interrupted between committed DB14 and DB15: close and reopen upgrade tab',async()=>{
  await newTab.close();newTab=await boot();
  assert.equal(await run(newTab,'version'),14);
  assert.deepEqual(await run(newTab,'raw',14),base14);
  await run(newTab,'captureCompany');
 });
 await check('DB14 held by other tab: blocked archive migration rejects and does not run late',async()=>{
  assert.equal(await run(oldTab,'hold',14),14);
  refused(await run(newTab,'migrate15'),/bloquée/i);
  await run(oldTab,'release');
  assert.deepEqual(await run(newTab,'raw',14),base14);
  assert.equal(await run(newTab,'version'),14);
 });
 await check('Explicit retry reaches DB15; all DB14 records unchanged',async()=>{
  assert.equal((await run(newTab,'migrate15')).ok,true);
  assert.equal(await run(newTab,'version'),15);assert.equal(await run(newTab,'ready'),true);
  const next=await run(newTab,'raw',15),s=next.settings,i=s.keys.indexOf('pdf-archive-index-v1');
  assert(i>=0);assert.deepEqual(s.values[i],[]);assert.deepEqual(next.pdfArchives,{keys:[],values:[]});
  s.keys.splice(i,1);s.values.splice(i,1);delete next.pdfArchives;assert.deepEqual(next,base14);
  refused(await run(oldTab,'oldWrite'),/version/i);refused(await run(newTab,'midWrite'),/version/i);
 });
 await check('Two DB15 writers in different tabs cannot duplicate numbering',async()=>{
  const parallel=await Promise.all([run(oldTab,'issue','A'),run(newTab,'issue','B')]);
  assert(parallel.some(r=>r.ok),JSON.stringify(parallel));
  for(let i=0;i<parallel.length;i++){if(parallel[i].ok)continue;refused(parallel[i],/modifiées depuis la revue|modifié|conflit/i);parallel[i]=await run(i===0?oldTab:newTab,'issue','RETRY '+i);assert.equal(parallel[i].ok,true,JSON.stringify(parallel[i]))}
  const [a,b]=parallel.map(r=>r.value);assert.notEqual(a.id,b.id);assert.notEqual(a.number,b.number);
  const list=await run(newTab,'list');assert.equal(list.length,3);assert.deepEqual(list.find(d=>d.id===initial.id),initial);assert.equal(new Set(list.map(d=>d.number)).size,3);
  const archived=await run(newTab,'archive',a.id);assert.equal(archived.version,1);assert.match(archived.sha,/^[0-9a-f]{64}$/);assert(archived.bytes.length>5);
  const before=await run(newTab,'content');await newTab.close();newTab=await boot();assert.equal(await run(newTab,'content'),before);assert.deepEqual(await run(newTab,'archive',a.id),archived);
 });
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/report.json',JSON.stringify({engine,checks,scope:'Two same-origin pages, real IndexedDB and repository commands, blocked requests drained by explicit old-version open, interruption between committed stages, not mid-transaction crash or physical device.'},null,2));
 assert.equal(checks.length,6);console.log('U4C_MULTITAB_PASS',engine,checks.length);
}finally{await browser?.close();server.kill()}
