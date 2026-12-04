import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const engine=process.argv[2],out=process.env.PROOF;assert(['chromium','webkit'].includes(engine)&&out);
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
const origin='http://127.0.0.1:18780',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18780','--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite unavailable');await new Promise(r=>setTimeout(r,100))}
 fs.mkdirSync(out,{recursive:true});browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage();
 await p.route(origin+'/lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Archive integration lab</title>'}));p.on('console',m=>{if(m.text().startsWith('U3I_CHECK'))console.log(m.text())});await p.goto(origin+'/lab.html');
 const report=await p.evaluate(async()=>{
 const D=await import('/src/domain/documents.ts'),R=await import('/src/data/documentVersionRepository.ts'),B=await import('/src/data/backup.ts'),K=await import('/src/data/documentVersionBackup.ts'),C=await import('/src/data/encryptedBackup.ts'),L=await import('/src/data/release.ts'),P=await import('/src/domain/presentation.ts'),PDF=await import('/src/pdf/render.ts'),X=await import('/src/data/rescue.ts'),S=await import('/src/data/reviewedRecord.ts'),Schema=await import('/src/data/repository.ts'),Crypto=await import('/labs/u3a-archive/crypto-lab.ts'),I=await import('/src/data/invoiceRevisionRepository.ts');
 const A=await import('/labs/u3a-archive/store-lab.mjs');
 const checks=[],ok=(v,m='assertion failed')=>{if(!v)throw Error(m)},eq=(a,b)=>ok(S.recordSnapshot(a)===S.recordSnapshot(b),'snapshot differs'),reject=async(fn,re)=>{try{await fn()}catch(e){ok(re.test(String(e)),String(e));return}throw Error('expected rejection')},check=async(name,fn)=>{try{await fn();checks.push({name,pass:true});console.log('U3I_CHECK PASS '+name)}catch(e){checks.push({name,pass:false,error:String(e)});console.log('U3I_CHECK FAIL '+name+' '+String(e));throw e}};
 const env={K,B,S,Schema,L,I},store=A.makeStore(env),company={...D.defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true},seed=new R.DocumentVersionLabRepository('factea-docu-lab-u3b-cap-seed');await seed.put('settings',company,'company');
 const d=await seed.finalize({...D.newDocument('FACTURE',20),client:'CLIENT LAB',object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await seed.company());
 await seed.saveVersion(await seed.readVersions(),d.id,{parent:1,patch:{},presentation:{theme:'atlas',options:{...P.defaultPresentation(),hideDate:true},issuer:d.issuerSnapshot},reason:'Présentation'},new Date(Date.now()+1000));
 const exported=await B.exportUnifiedBackup(seed),wire=K.documentVersionBackupWire(exported.base,exported.versions),target=new R.DocumentVersionLabRepository('factea-docu-lab-u3b-cap-target');await L.initializeDocumentVersionLab(wire,target);
 await store.upgrade(target.name,await store.readRaw(target.name,14));
 const rows=await Promise.all(store.entries(K.parseDocumentVersionBackup(wire)).map(async({id,entry})=>store.archive(id,entry,new Uint8Array(PDF.renderPdf(entry.document,company,entry.presentation.theme,entry.presentation.options,entry.presentation.options.hideDate?'UNDATED_COPY':undefined).pdf.output('arraybuffer')))));
 const raw=await store.readRaw(target.name,15),empty=await store.exportWire(raw);
 await check('precommit backup cap refuses archive without changes',async()=>{await reject(()=>store.add(target.name,raw,rows,false,1024),/budget/);eq(await store.readRaw(target.name,15),raw)});
 await check('admitted archive remains exportable under cap',async()=>{await store.add(target.name,raw,[rows[0]]);const r=await store.readRaw(target.name,15),w=await store.exportWire(r);await store.validateWire(w);ok(w.archives.length===1)});
 await check('real codec rejects over 50 MiB; existing state preserved',async()=>{const before=await store.readRaw(target.name,15);await reject(()=>Crypto.encryptWire({padding:'a'.repeat(C.MAX_BACKUP_BYTES)},'synthetic archive phrase'),/trop volumineuse/);eq(await store.readRaw(target.name,15),before)});
 // Bounded quota injection, separate throwaway database. Never fill the runner disk.
 const quota=await new Promise((resolve,reject)=>{const r=indexedDB.open('factea-u3a-quota-probe-only',1);r.onupgradeneeded=()=>r.result.createObjectStore('bytes');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 const write=bytes=>new Promise((resolve,reject)=>{const t=quota.transaction('bytes','readwrite');t.objectStore('bytes').add(bytes,1);t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('abort'))});
 const remove=()=>new Promise((resolve,reject)=>{const t=quota.transaction('bytes','readwrite');t.objectStore('bytes').clear();t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('abort'))});
 let capacity={mode:'bounded 32 MiB binary probe; no claim of exhaustion',maxSuccessful:0,quotaExceeded:false,error:null};
 await check('bounded binary storage and readback',async()=>{for(const size of [1,4,16,32]){const bytes=new Uint8Array(size*1024*1024);bytes[0]=19;bytes[bytes.length-1]=37;try{await write(bytes)}catch(e){if(e.name==='QuotaExceededError'){capacity.quotaExceeded=true;capacity.error=e.name;break}throw e}const read=await new Promise((res,rej)=>{const t=quota.transaction('bytes','readonly'),r=t.objectStore('bytes').get(1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});ok(read.length===bytes.length&&read[0]===19&&read[read.length-1]===37);capacity.maxSuccessful=size;await remove()}ok(capacity.maxSuccessful>=1||capacity.quotaExceeded);quota.close()});
 await check('actual 50 MiB encrypted boundary roundtrip (synthetic payload)',async()=>{const payload={padding:'a'.repeat(C.MAX_BACKUP_BYTES-14)};const len=new TextEncoder().encode(JSON.stringify(payload)).length;ok(len===C.MAX_BACKUP_BYTES,'boundary fixture length');const bytes=await Crypto.encryptWire(payload,'synthetic archive phrase');ok(bytes.length===C.MAX_ENCRYPTED_BYTES);const parsed=await Crypto.decryptWire(bytes,'synthetic archive phrase',x=>x);ok(parsed.padding.length===payload.padding.length)});
 return {checks,capacity,initialWireBytes:new TextEncoder().encode(JSON.stringify(empty)).length,scope:'bounded synthetic storage probe; codec limit is not device quota; full module data and actual device not tested'};
 });
 fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));console.log('U3_CAPACITY_REPORT',JSON.stringify(report));assert(report.checks.every(x=>x.pass),JSON.stringify(report.checks));
}finally{if(browser)await browser.close();server.kill()}
