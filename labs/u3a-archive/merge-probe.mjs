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
 const env={K,B,S,Schema,L,I},store=A.makeStore(env),baseName='factea-docu-lab-u3b-merge',company={...D.defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true};
 const draft=type=>({...D.newDocument(type,20),client:'CLIENT LAB '+type,object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]});
 const old=new Schema.Repository(baseName+'-old');await old.put('settings',company,'company');const original=await old.finalize(draft('FACTURE'),await old.company());
 await I.saveInvoicePresentation(old,await I.readInvoiceRevisionWorkspace(old),original.id,{hideDate:true,clientBankName:'TEST',reason:'Legacy',confirmed:true},new Date(Date.now()+1000));
 const oldWire=B.revisionBackupWire(await B.exportBackup(old)),lab=new R.DocumentVersionLabRepository(old.name);
 const request=(d,parent,reason,hideDate)=>({parent,patch:{},presentation:{theme:'atlas',options:{...P.defaultPresentation(),hideDate},issuer:d.issuerSnapshot},reason});
 await lab.saveVersion(await lab.readVersions(),original.id,request(original,2,'Continuation',false),new Date(Date.now()+2000));
 const prefix=await B.exportUnifiedBackup(lab),wire=K.documentVersionBackupWire(prefix.base,prefix.versions);
 const render=async w=>{const parsed=K.parseDocumentVersionBackup(w);return Promise.all(store.entries(parsed).map(async({id,entry})=>{
  const mode=entry.document.type==='FACTURE'&&entry.presentation.options.hideDate?'UNDATED_COPY':undefined;
  const bytes=new Uint8Array(PDF.renderPdf(entry.document,{...parsed.base.company,...entry.presentation.issuer.identity},entry.presentation.theme,entry.presentation.options,mode).pdf.output('arraybuffer'));
  return store.archive(id,entry,bytes)
 }))};
 const init=async(suffix,w)=>{const repo=new R.DocumentVersionLabRepository(baseName+'-'+suffix);await L.initializeDocumentVersionLab(w,repo);return repo};
 const stable=w=>{const p=K.parseDocumentVersionBackup(w),{exportedAt,...base}=p.base;return {base,versions:p.versions}};
 const local=await init('local',wire),local14=await store.readRaw(local.name,14),localRows=await render(wire);await store.upgrade(local.name,local14,localRows);
 const localRaw=await store.readRaw(local.name,15),localWire=await store.exportWire(localRaw);
 await check('legacy prefix V1/V2 never fabricated, V3 continuation stored',async()=>{ok(prefix.versions.native.length===0&&prefix.versions.continuations[0].legacyCount===2);ok(localRows.length===1&&JSON.parse(localRows[0].id)[1]===3)});
 await lab.saveVersion(await lab.readVersions(),original.id,request(original,3,'Continuation suivante',true),new Date(Date.now()+3000));
 const remoteBackup=await B.exportUnifiedBackup(lab),remote13=K.documentVersionBackupWire(remoteBackup.base,remoteBackup.versions),remote=await init('remote',remote13),remote14=await store.readRaw(remote.name,14);
 const newRows=(await render(remote13)).filter(r=>JSON.parse(r.id)[1]===4);ok(newRows.length===1);await store.upgrade(remote.name,remote14,[...localRows,...newRows]);
 const remoteWire=await store.exportWire(await store.readRaw(remote.name,15));
 const stage=async(suffix,current,incoming)=>{const target=await init(suffix,current);const expected=await B.exportUnifiedBackup(target),input=K.parseDocumentVersionBackup(incoming);const review=B.reviewUnifiedBackupRestore(expected,input);ok(review.ok,review.reason);await B.restoreUnifiedBackup(target,input,expected);return store.readRaw(target.name,14)};
 const staged=await stage('stage',localWire.base,remoteWire.base);
 await check('actual V13 restore extends legacy continuation to V4',async()=>{const x=K.parseDocumentVersionBackup(await store.buildWire(staged));ok(x.versions.continuations[0].entries.length===2);eq(x.base.revisions,prefix.base.revisions);eq(x.base.documents,prefix.base.documents)});
 await check('full synthetic merge atomic abort',async()=>{await reject(()=>store.commitMerge(local.name,localRaw,staged,remoteWire,true),/abort merge injected/);eq(await store.readRaw(local.name,15),localRaw)});
 await check('archive conflicts with identical version rejected',async()=>{
  const other=await init('conflict',remote13),different=(await render(remote13)).find(r=>JSON.parse(r.id)[1]===3);ok(different.sha!==localRows[0].sha,'rerender did not differ');
  await store.upgrade(other.name,await store.readRaw(other.name,14),[different,...newRows]);const conflict=await store.exportWire(await store.readRaw(other.name,15));
  await reject(()=>store.commitMerge(local.name,localRaw,staged,conflict),/archive divergence/);eq(await store.readRaw(local.name,15),localRaw)
 });
 await check('concurrent merge one winner; preserve exact V3 and V4',async()=>{
  const result=await Promise.allSettled([store.commitMerge(local.name,localRaw,staged,remoteWire),store.commitMerge(local.name,localRaw,staged,remoteWire)]);
  ok(result.filter(r=>r.status==='fulfilled').length===1);ok(result.some(r=>r.status==='rejected'&&/stale snapshot/.test(String(r.reason))));
  const out=await store.exportWire(await store.readRaw(local.name,15));eq(out.archives,remoteWire.archives);eq(stable(out.base),stable(remoteWire.base))
 });
 await check('old V13 with shorter history preserves newer versions and archives',async()=>{
  const current=await store.readRaw(local.name,15),before=await store.exportWire(current),restored=await stage('old-v13',before.base,localWire.base);
  // Older V13 input contains no archive data. Use an empty archive index, not a fabricated archive.
  await store.commitMerge(local.name,current,restored,{version:14,base:localWire.base,index:[],archives:[]});
  const after=await store.exportWire(await store.readRaw(local.name,15));eq(after.archives,before.archives);eq(stable(after.base),stable(before.base))
 });
 await check('old V12 backup preserves continuation and both archived copies',async()=>{
  const current=await store.readRaw(local.name,15),before=await store.exportWire(current),restored=await stage('old-v12',before.base,oldWire);
  const empty=K.parseDocumentVersionBackup(oldWire),v13=K.documentVersionBackupWire(empty.base,empty.versions);
  await store.commitMerge(local.name,current,restored,{version:14,base:v13,index:[],archives:[]});
  const after=await store.exportWire(await store.readRaw(local.name,15));eq(after.archives,before.archives);eq(stable(after.base),stable(before.base))
 });
 await check('real 50 MiB encrypted codec rejects oversize before encryption',async()=>{
  await reject(()=>Crypto.encryptWire({padding:'a'.repeat(C.MAX_BACKUP_BYTES)},'synthetic archive phrase'),/trop volumineuse/);
  ok(C.MAX_BACKUP_BYTES===50*1024*1024)
 });
 const final=await store.exportWire(await store.readRaw(local.name,15));
 return {checks,archiveCount:final.archives.length,legacyCount:2,continuationCount:2,scope:'Lab-only synthetic minimum settings. Existing V13 restore executed in isolated staging; atomic DB15 CAS commit. Legacy PDFs not recovered; archive bytes generated now, not proof of historical originals. Real 50 MiB codec boundary only; no quota exhaustion, no actual product merge.'};
 });
 fs.writeFileSync(out+'/report.json',JSON.stringify(report,null,2));console.log('U3_MERGE_REPORT',JSON.stringify(report));assert(report.checks.every(x=>x.pass),JSON.stringify(report.checks));
}finally{if(browser)await browser.close();server.kill()}
