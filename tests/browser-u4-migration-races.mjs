import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],out=process.env.PROOF,{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert(['chromium','webkit'].includes(engine));assert(out);
const origin='http://127.0.0.1:18790',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18790','--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite unavailable');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage();
 await p.route(origin+'/migration.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Migration CAS race lab</title>'}));await p.goto(origin+'/migration.html');
 p.on('console',m=>{if(m.text().startsWith('U4C_RACE'))console.log(m.text())});
 const report=await p.evaluate(async()=>{
  const X=await import('/src/data/archiveRepository.ts'),R=await import('/src/data/repository.ts'),V=await import('/src/data/documentVersionRepository.ts'),L=await import('/src/data/release.ts'),B=await import('/src/data/backup.ts'),C=await import('/src/data/encryptedBackup.ts'),D=await import('/src/domain/documents.ts'),A=await import('/src/data/archiveBackup.ts'),S=await import('/src/data/reviewedRecord.ts'),{ArchiveLabRepository}=await import('/src/data/archiveLabRepository.ts');
  const checks=[],ok=(v,m)=>{if(!v)throw Error(m||'assertion failed')},eq=(a,b)=>ok(S.recordSnapshot(a)===S.recordSnapshot(b),'snapshot mismatch'),reject=async(fn,re)=>{try{await fn()}catch(e){ok(re.test(String(e)),String(e));return}throw Error('expected refusal')},check=async(label,fn)=>{await fn();checks.push(label);console.log('U4C_RACE_CHECK PASS '+label)};
  const root='factea-docu-lab-u3c-cas-race',password='synthetic race backup phrase',nativeOpen=indexedDB.open,proto=IDBFactory.prototype,original=proto.open;
  const draft=tag=>({...D.newDocument('FACTURE',20),client:'TEST '+tag,object:'Synthetic',lines:[{id:crypto.randomUUID(),designation:'Article',unit:'Piece',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
  const init=async name=>{const repo=new R.Repository(name);await L.initializeRelease(B.parseBackup({version:3,company:{...D.defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true},documents:[],clients:[],catalog:[],counters:[]}),repo);const d=await repo.finalize(draft('ORIGINAL'),await repo.company());return {repo,d}};
  const ver=async name=>(await indexedDB.databases()).find(x=>x.name===name)?.version;
  const enc=review=>review.version===13?C.encryptBackup(review.backup,password):C.encryptDocumentVersionBackup(review.backup,password);
  const go=(name,review,bytes)=>X.executeReviewedArchiveMigrationLab(name,review,bytes,password);
  const rawOpen=(name,v)=>new Promise((resolve,reject)=>{const q=nativeOpen.call(indexedDB,name,v);q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  // Test-side interposition only. Schedule a real committed write before versionchange;
  // closing the handle after creating the transaction allows the upgrade to proceed.
  const write=(db,tag)=>new Promise((resolve,reject)=>{const tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings'),q=store.get('company');q.onsuccess=()=>store.put({...q.result,address:tag},'company');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);db.close()});
  const raceBefore=async(name,v,review,bytes,tag)=>{
   const holder=await rawOpen(name,v);let pending,hit=0;
   try{
    proto.open=function(n,version){if(n===name&&version===v+1){hit++;pending=write(holder,tag)}return nativeOpen.call(this,n,...(version===undefined?[]:[version]))};
    await reject(()=>go(name,review,bytes),/Base modifiée depuis la revue/);
    ok(hit===1&&pending,'race injection not reached');await pending;
   }finally{proto.open=original;holder.close()}
   ok(await ver(name)===v,'schema changed despite stale raw data');
  };
  const resume=async(name,oldDoc,tag)=>{const review=await X.reviewArchiveMigrationLab(name),wire=await go(name,review,await enc(review));ok(await ver(name)===15&&await X.archiveLabReady(name));const repo=new ArchiveLabRepository(name);ok((await repo.company()).address===tag);eq((await repo.listDocuments()).find(d=>d.id===oldDoc.id),oldDoc);ok(A.archiveWireContent(wire)===A.archiveWireContent(await X.exportArchiveLab(name)))};
  await check('DB13 write after authenticated preflight aborts 13→14 transaction; fresh review succeeds',async()=>{const name=root+'-13',{repo,d}=await init(name),review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);await raceBefore(name,13,review,bytes,'RACE DB13');ok((await repo.company()).address==='RACE DB13');eq((await repo.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE DB13')});
  await check('DB14 write after authenticated preflight aborts 14→15 transaction; fresh V13 review succeeds',async()=>{const name=root+'-14',{d}=await init(name),mid=new V.DocumentVersionLabRepository(name),db=await mid.open();db.close();const review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);await raceBefore(name,14,review,bytes,'RACE DB14');ok((await mid.company()).address==='RACE DB14');eq((await mid.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE DB14')});
  await check('write between committed stages rejects second upgrade; DB14 change survives and resume succeeds',async()=>{const name=root+'-between',{d}=await init(name),review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);let pending,hit=0;
   try{
    proto.open=function(n,v){const q=nativeOpen.call(this,n,...(v===undefined?[]:[v]));if(n===name&&v===14){q.addEventListener('success',()=>{hit++;pending=write(q.result,'RACE BETWEEN')},{once:true})}return q};
    await reject(()=>go(name,review,bytes),/Base modifiée depuis la revue/);ok(hit===1&&pending,'between-stage injection not reached');await pending;
   }finally{proto.open=original}
   ok(await ver(name)===14);const mid=new V.DocumentVersionLabRepository(name);ok((await mid.company()).address==='RACE BETWEEN');eq((await mid.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE BETWEEN')
  });
  return {checks,scope:'Synthetic browser-only deterministic write injection through native IndexedDB requests; no product hook, real schema rollback and committed concurrent mutation; not physical device or crash during storage commit'};
 });
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));assert.equal(report.checks.length,3);console.log('U4C_RACE_PASS',engine,report.checks.length);
}finally{await browser?.close();server.kill()}
