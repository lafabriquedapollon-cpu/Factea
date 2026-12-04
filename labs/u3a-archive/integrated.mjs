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
 const seed=new R.DocumentVersionLabRepository('factea-docu-lab-u3b-seed'),company={...D.defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true};await seed.put('settings',company,'company');
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){
  const d=await seed.finalize({...D.newDocument(type==='CANCELLED'?'BC':type,20),client:'CLIENT LAB '+type,object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await seed.company());
  if(type==='CANCELLED')await seed.cancel(d.id,d);else await seed.saveVersion(await seed.readVersions(),d.id,{parent:1,patch:{},presentation:{theme:'atlas',options:{...P.defaultPresentation(),hideDate:true},issuer:d.issuerSnapshot},reason:'Présentation lab'},new Date(Date.now()+1000));
 }
 const exported=await B.exportUnifiedBackup(seed),wire=K.documentVersionBackupWire(exported.base,exported.versions),source=new R.DocumentVersionLabRepository('factea-docu-lab-u3b-source');await L.initializeDocumentVersionLab(wire,source);
 const env={K,B,S,Schema,L,I},store=A.makeStore(env),name=source.name,baseline=await store.readRaw(name,14),clean=await store.buildWire(baseline),entries=store.entries(K.parseDocumentVersionBackup(wire)),archives=[],unsupported=[];
 const stable=w=>{const b=K.parseDocumentVersionBackup(w);const {exportedAt,...rest}=b.base;return {base:rest,versions:b.versions}};
 eq(stable(clean),stable(wire));
 for(const {id,entry:v} of entries){
  const noOptions=S.recordSnapshot(v.presentation.options)===S.recordSnapshot(P.defaultPresentation());
  const supported=P.canPersonalize(v.document);
  if(!supported&&!noOptions){unsupported.push({id,type:v.document.type,version:v.version});continue}
  const mode=v.document.type==='FACTURE'&&v.presentation.options.hideDate?'UNDATED_COPY':undefined;
  const bytes=new Uint8Array(PDF.renderPdf(v.document,{...exported.base.company,...v.presentation.issuer.identity},v.presentation.theme,supported?v.presentation.options:undefined,mode).pdf.output('arraybuffer'));
  archives.push(await store.archive(id,v,bytes));
 }
 await check('all native snapshots inventoried, unsupported never archived',async()=>{ok(entries.length===11&&archives.length===8&&unsupported.length===3);ok(unsupported.every(x=>x.version===2&&['DEVIS','BC','PROFORMA'].includes(x.type)))});
 await check('migration abort preserves DB14 and old reader',async()=>{await reject(()=>store.upgrade(name,baseline,[],true),/abort/i);eq(await store.readRaw(name,14),baseline);ok((await X.readDocumentVersionLabRescue(name)).dbVersion===14)});
 await check('migration DB14 to DB15 preserves all previous records',async()=>{await store.upgrade(name,baseline);const next=await store.readRaw(name,15);eq(store.withoutArchive(next),baseline);eq(next.pdfArchives,[]);eq(stable(await store.buildWire(next)),stable(wire))});
 await check('DB14 repository and rescue fence reject DB15',async()=>{await reject(()=>source.open(),/version/i);await reject(()=>X.readDocumentVersionLabRescue(name),/incompatible/i)});
 const first=archives[0],remaining=archives.slice(1);
 await check('archive write rollback on duplicate request (no partial rows/index)',async()=>{const before=await store.readRaw(name,15);await reject(()=>store.add(name,before,[first],true),/abort|constraint/i);eq(await store.readRaw(name,15),before)});
 await check('concurrent CAS: one winner, one refused',async()=>{const before=await store.readRaw(name,15),r=await Promise.allSettled([store.add(name,before,[first]),store.add(name,before,[first])]);ok(r.filter(x=>x.status==='fulfilled').length===1);ok((await store.readRaw(name,15)).pdfArchives.length===1)});
 await check('append remaining exact archives; immutable source and counters',async()=>{await store.add(name,await store.readRaw(name,15),remaining);const current=await store.readRaw(name,15);eq(store.withoutArchive(current),baseline);ok(current.pdfArchives.length===8);await reject(()=>store.add(name,current,[first]),/duplicate|existe/i);eq(await store.readRaw(name,15),current)});
 await check('stale snapshot and invalid reference rejected before writes',async()=>{const current=await store.readRaw(name,15);await reject(()=>store.add(name,current,[{...first,id:'missing'}]),/reference/i);await reject(()=>store.add(name,baseline,[first]),/stale/i);eq(await store.readRaw(name,15),current)});
 const read=await store.readRaw(name,15),packageWire=await store.exportWire(read),validated=await store.validateWire(packageWire);
 await check('archive index/byte completeness and actual V13 decoder fence',async()=>{ok(validated.archives.length===8);await reject(async()=>K.parseDocumentVersionBackup(packageWire),/^Error: Révisions hors V12$/);const missing=structuredClone(packageWire);missing.archives.pop();await reject(()=>store.validateWire(missing),/index/i);const dupe=structuredClone(packageWire);dupe.archives.push(dupe.archives[0]);await reject(()=>store.validateWire(dupe),/duplicate|index/i);const bad=structuredClone(packageWire);bad.archives[0].snapshotSha='0'.repeat(64);await reject(()=>store.validateWire(bad),/snapshot/i);const tamper=structuredClone(packageWire);tamper.archives[0].b64=(tamper.archives[0].b64[0]==='A'?'B':'A')+tamper.archives[0].b64.slice(1);await reject(()=>store.validateWire(tamper),/hash|PDF/i)});
 await check('backup 50 MiB budget guard (small forced threshold, not real quota)',async()=>{await reject(()=>store.validateWire(packageWire,1024),/budget/i);ok(new TextEncoder().encode(JSON.stringify(packageWire)).length<C.MAX_BACKUP_BYTES);eq(await store.readRaw(name,15),read)});
 let decrypted;
 await check('encrypted archive envelope using exact crypto core copied into lab',async()=>{const encrypted=await Crypto.encryptWire(packageWire,'synthetic archive phrase');decrypted=await Crypto.decryptWire(encrypted,'synthetic archive phrase',x=>x);eq(decrypted,packageWire);await store.validateWire(decrypted);await reject(()=>C.decryptDocumentVersionBackup(encrypted,'synthetic archive phrase'),/invalide/i);const bad=encrypted.slice();bad[bad.length-1]^=1;await reject(()=>Crypto.decryptWire(bad,'synthetic archive phrase',x=>x),/altérée/i);await reject(()=>Crypto.decryptWire(encrypted,'wrong archive phrase',x=>x),/incorrecte/i)});
 await check('fresh staged restore using actual DB14 initializer then atomic upgrade with archive bytes',async()=>{const input=await store.validateWire(decrypted),target=new R.DocumentVersionLabRepository('factea-docu-lab-u3b-restore');await L.initializeDocumentVersionLab(input.base,target);const staged=await store.readRaw(target.name,14);await store.upgrade(target.name,staged,input.archives);const restored=await store.exportWire(await store.readRaw(target.name,15));eq(restored.archives,packageWire.archives);eq(restored.index,packageWire.index);eq(stable(restored.base),stable(packageWire.base))});
 await check('readonly export refuses write and absent names, exact bytes after reopen',async()=>{const before=await store.readRaw(name,15);await store.assertReadonly(name);await reject(()=>store.readRaw('factea-docu-lab-u3b-absent',15),/absent/i);ok(!(await indexedDB.databases()).some(d=>d.name==='factea-docu-lab-u3b-absent'));eq(await store.exportWire(await store.readRaw(name,15)),{...packageWire,base:(await store.exportWire(before)).base});eq(await store.readRaw(name,15),before)});
 await check('corrupted stored PDF rejected by rescue validation, no auto repair',async()=>{await store.corruptForTest(name,first.id);const bad=await store.readRaw(name,15);await reject(()=>store.exportWire(bad),/hash|PDF/i);eq(await store.readRaw(name,15),bad)});
 return {checks,archived:archives.length,unsupported,bytes:archives.reduce((n,x)=>n+x.bytes.length,0),backupBytes:new TextEncoder().encode(JSON.stringify(packageWire)).length,scope:'Actual FACTEA DB14 and V13 initializer/validator; isolated DB15 prototype, staged fresh restore only, no actual quota exhaustion, no full merge, no PDF policy change, no physical device'};
 });
 fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));console.log('U3_INTEGRATED_REPORT',JSON.stringify(report));assert(report.checks.every(x=>x.pass),JSON.stringify(report.checks));
}finally{if(browser)await browser.close();server.kill()}
