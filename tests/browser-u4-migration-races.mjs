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
  // Defer only the targeted open request until a real competing transaction
  // has completed AND its connection has closed. No simulated CAS result.
  const write=async(name,v,tag)=>{const db=await rawOpen(name,v);try{await new Promise((resolve,reject)=>{const tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings'),q=store.get('company');q.onsuccess=()=>store.put({...q.result,address:tag},'company');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)})}finally{db.close()}};
  const raceBefore=async(name,v,review,bytes,tag)=>{
   let pending,hit=0,committed=false,opened=false,injectionError;
   try{
    proto.open=function(n,version){
     if(n!==name||version!==v+1)return nativeOpen.call(this,n,...(version===undefined?[]:[version]));
     hit++;let actual;const handlers={},facade={};
     for(const key of ['onsuccess','onerror','onblocked','onupgradeneeded'])Object.defineProperty(facade,key,{get:()=>handlers[key],set:fn=>{handlers[key]=fn}});
     for(const key of ['result','transaction','error'])Object.defineProperty(facade,key,{get:()=>key==='error'&&injectionError?injectionError:actual?.[key]});
     pending=write(name,v,tag).then(()=>{
      committed=true;actual=nativeOpen.call(indexedDB,name,version);opened=true;
      for(const key of ['onsuccess','onerror','onblocked','onupgradeneeded'])actual[key]=event=>handlers[key]?.call(facade,event);
     }).catch(error=>{injectionError=error;handlers.onerror?.call(facade)});
     return facade;
    };
    await reject(()=>go(name,review,bytes),/Base modifiée depuis la revue/);
    ok(hit===1&&pending,'race injection not reached');await pending;
    ok(committed&&opened&&!injectionError,'native competing write/open did not complete');
   }finally{proto.open=original}
   ok(await ver(name)===v,'schema changed despite stale raw data');
  };
  const resume=async(name,oldDoc,tag)=>{const review=await X.reviewArchiveMigrationLab(name),wire=await go(name,review,await enc(review));ok(await ver(name)===15&&await X.archiveLabReady(name));const repo=new ArchiveLabRepository(name);ok((await repo.company()).address===tag);eq((await repo.listDocuments()).find(d=>d.id===oldDoc.id),oldDoc);ok(A.archiveWireContent(wire)===A.archiveWireContent(await X.exportArchiveLab(name)))};
  await check('DB13 write after authenticated preflight aborts 13→14 transaction; fresh review succeeds',async()=>{const name=root+'-13',{repo,d}=await init(name),review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);await raceBefore(name,13,review,bytes,'RACE DB13');ok((await repo.company()).address==='RACE DB13');eq((await repo.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE DB13')});
  await check('DB14 write after authenticated preflight aborts 14→15 transaction; fresh V13 review succeeds',async()=>{const name=root+'-14',{d}=await init(name),mid=new V.DocumentVersionLabRepository(name),db=await mid.open();db.close();const review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);await raceBefore(name,14,review,bytes,'RACE DB14');ok((await mid.company()).address==='RACE DB14');eq((await mid.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE DB14')});
  await check('write between committed stages rejects second upgrade; DB14 change survives and resume succeeds',async()=>{const name=root+'-between',{d}=await init(name),review=await X.reviewArchiveMigrationLab(name),bytes=await enc(review);
   await raceBefore(name,14,review,bytes,'RACE BETWEEN');
   const mid=new V.DocumentVersionLabRepository(name);ok((await mid.company()).address==='RACE BETWEEN');eq((await mid.listDocuments()).find(x=>x.id===d.id),d);await resume(name,d,'RACE BETWEEN')
  });
  return {checks,scope:'Synthetic test-side deferred open facade forwards actual native IndexedDB request events; real committed write and real versionchange rollback, no product hook. Not physical device or crash during storage commit.'};
 });
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));assert.equal(report.checks.length,3);console.log('U4C_RACE_PASS',engine,report.checks.length);
}finally{await browser?.close();server.kill()}
