import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
const engine=process.argv[2],out=process.env.PROOF,{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
assert(['chromium','webkit'].includes(engine));assert(out);
const multi=process.env.FACTEA_MULTIPAGE==='1',beforeFile='src/pdf/render.before-u4c6a.ts';
if(multi)fs.writeFileSync(beforeFile,execFileSync('git',['show','3a6407f98e8698013262ce0b7e49d9d817feb2d5:src/pdf/render.ts']));
const origin='http://127.0.0.1:18786',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18786','--strictPort'],{stdio:'inherit'});let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite unavailable');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage();
 await p.route(origin+'/archive.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>PDF semantics lab</title>'}));await p.goto(origin+'/archive.html');
 const report=await p.evaluate(async multi=>{
  const D=await import('/src/domain/documents.ts'),R=await import('/src/data/repository.ts'),B=await import('/src/data/backup.ts'),I=await import('/src/data/invoiceRevisionRepository.ts'),IR=await import('/src/domain/invoiceRevision.ts'),P=await import('/src/domain/presentation.ts'),S=await import('/src/data/reviewedRecord.ts'),A=await import('/src/data/archiveBackup.ts'),X=await import('/src/data/archiveRepository.ts'),V=await import('/src/domain/versionPdf.ts'),C=await import('/src/domain/documentVersionCompatibility.ts'),PDF=await import('/src/pdf/render.ts'),{ArchiveLabRepository}=await import('/src/data/archiveLabRepository.ts');
  const ok=(v,m)=>{if(!v)throw Error(m||'assertion failed')},eq=(a,b)=>ok(S.recordSnapshot(a)===S.recordSnapshot(b),'snapshot mismatch'),reject=async(fn,re)=>{try{await fn()}catch(e){ok(re.test(String(e)),String(e));return}throw Error('expected refusal')};
  const root='factea-docu-lab-u3c-semantic-marks',seed=new R.Repository(root+'-seed');
  const historical={...D.defaultCompany(),name:'ISSUER HISTORICAL',address:'Rabat',onboardingCompleted:true},currentCompany={...historical,name:'ISSUER CURRENT'};
  const draft=(type,client)=>({...D.newDocument(type,20),client,object:'Original object',lines:Array.from({length:multi?60:1},(_,i)=>({id:crypto.randomUUID(),designation:'Test item'+(multi?' '+String(i+1).padStart(2,'0'):''),unit:'Piece',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}))});
  const changedLines=d=>d.lines.map(l=>({...l,quantity:3}));
  await seed.put('settings',historical,'company');
  const legacy=await seed.finalize(draft('FACTURE','CLIENT LEGACY KNOWN'),await seed.company());
  const unknown=await seed.finalize(draft('FACTURE','CLIENT LEGACY UNKNOWN'),await seed.company());
  await I.saveInvoicePresentation(seed,await I.readInvoiceRevisionWorkspace(seed),legacy.id,{hideDate:true,clientBankName:'BANK LEGACY',reason:'Presentation',confirmed:true},new Date(Date.now()+1000));
  await I.saveInvoiceRevision(seed,await I.readInvoiceRevisionWorkspace(seed),legacy.id,{fields:{...IR.invoiceRevisionFields(legacy),lines:changedLines(legacy)},reason:'Correction',reference:'TEST',distribution:'UNKNOWN',confirmed:true},new Date(Date.now()+2000));
  await seed.put('settings',currentCompany,'company');
  const old=await B.exportBackup(seed);delete old.documents.find(d=>d.id===unknown.id).issuerSnapshot;
  const name=root+'-db';await X.initializeArchiveLab(B.revisionBackupWire(old),name);
  const repo=new ArchiveLabRepository(name),cases=[];
  const Before=multi?await import('/src/pdf/render.before-u4c6a.ts'):null;
  const evidence=plan=>{if(!Before)return {};const args=[plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified],a=Before.renderPdf(...args),b=PDF.renderPdf(...args);for(const page of Array.from({length:b.pageCount},(_,i)=>i+1)){const rows=b.layout.filter(r=>r.page===page),notices=rows.filter(r=>r.kind.startsWith('continuation-')),body=rows.filter(r=>!r.kind.startsWith('continuation-'));if(notices.length&&body.length)ok(Math.max(...notices.map(r=>r.end))<=Math.min(...body.map(r=>r.y)),'continuation notice overlaps content');}return {beforeBytes:Array.from(new Uint8Array(a.pdf.output('arraybuffer'))),beforePages:a.pageCount,afterPages:b.pageCount};};
  const find=async id=>(await repo.readVersions()).documents.find(d=>d.id===id);
  const legacyEntry=async(id,version)=>{const w=await repo.readVersions();return C.projectLegacyDocumentTimelines(w.documents,w.legacy).find(t=>t.documentId===id).versions.find(v=>v.version===version)};
  const renderLegacy=async(label,id,version,share)=>{
   const d=await find(id),entry=await legacyEntry(id,version),plan=V.versionPdfPlan(entry,d,await repo.company());
   ok(plan.unified.reconstruction);ok(plan.shareAllowed===share,label+' share policy');
   if(share)await X.authorizeArchiveDiffusion(name,id,entry,S.recordSnapshot(d),null);
   else await reject(()=>X.authorizeArchiveDiffusion(name,id,entry,S.recordSnapshot(d),null),/non diffusable|annulé/);
   await reject(()=>X.archiveLabVersion(name,id,version,S.recordSnapshot(entry),S.recordSnapshot(d)),/Snapshot complet absent/);
   const bytes=Array.from(new Uint8Array(PDF.renderPdf(plan.doc,plan.issuer,plan.theme,plan.options,undefined,plan.unified).pdf.output('arraybuffer')));
   cases.push({label,number:d.number,date:entry.document.date,client:entry.document.client,bytes,version,share,archive:false,...evidence(plan)});
  };
  await renderLegacy('legacy-original',legacy.id,1,true);
  await renderLegacy('legacy-undated',legacy.id,2,true);
  await renderLegacy('legacy-correction',legacy.id,3,true);
  await renderLegacy('legacy-unknown',unknown.id,1,false);
  ok((await X.exportArchiveLab(name)).archives.length===0,'legacy fabricated archive');
  for(const type of ['FACTURE','DEVIS']){
   const d=await repo.finalize(draft(type,'CLIENT NATIVE '+type),await repo.company());
   const archive=async version=>{const w=await repo.readVersions(),entry=w.versions.native.find(c=>c.documentId===d.id).entries.find(e=>e.version===version),src=await find(d.id);return {entry,row:await X.archiveLabVersion(name,d.id,version,S.recordSnapshot(entry),S.recordSnapshot(src))}};
   const original=await archive(1);
   await repo.saveVersion(await repo.readVersions(),d.id,{parent:1,patch:{lines:changedLines(d)},presentation:{theme:'atlas',options:{...P.defaultPresentation(),hideDate:true},issuer:d.issuerSnapshot},reason:'Combined version'},new Date(Date.now()+3000));
   const {entry,row}=await archive(2);ok(entry.kind===(type==='FACTURE'?'RECTIFICATION_PROPOSAL':'COMMERCIAL_REVISION'),'classification');
   eq(await find(d.id),d);eq((await archive(1)).row,original.row);eq((await archive(2)).row,row);
   await X.authorizeArchiveDiffusion(name,d.id,entry,S.recordSnapshot(d),row.sha);
   cases.push({label:type==='FACTURE'?'native-correction-undated':'native-revision-undated',number:d.number,date:d.date,client:d.client,bytes:Array.from(row.bytes),sha:row.sha,version:2,share:true,archive:true,...evidence(V.versionPdfPlan(entry,d,await repo.company()))});
  }
  if(multi){
   const d=await repo.finalize(draft('PROFORMA','CLIENT NATIVE PROFORMA'),await repo.company()),w=await repo.readVersions(),entry=w.versions.native.find(c=>c.documentId===d.id).entries[0];
   const row=await X.archiveLabVersion(name,d.id,1,S.recordSnapshot(entry),S.recordSnapshot(d));
   cases.push({label:'native-proforma',number:d.number,date:d.date,client:d.client,bytes:Array.from(row.bytes),sha:row.sha,version:1,share:true,archive:true,...evidence(V.versionPdfPlan(entry,d,await repo.company()))});
  }
  const before=await X.exportArchiveLab(name);
  await repo.cancel(legacy.id,await find(legacy.id));
  await renderLegacy('legacy-cancelled',legacy.id,1,false);
  const after=await X.exportArchiveLab(name);eq(after.archives,before.archives);eq(after.index,before.index);
  ok(after.archives.length===(multi?5:4),'unexpected native archive count');
  return {cases,archiveCount:after.archives.length};
 },multi);
 fs.mkdirSync(out,{recursive:true});
 const norm=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim().toUpperCase();
 const reportRows=[];
 assert.equal(report.cases.length,multi?8:7);assert.equal(report.archiveCount,multi?5:4);
 for(const row of report.cases){
  const {bytes,beforeBytes,...meta}=row,b=Buffer.from(bytes),file=path.join(out,row.label+'.pdf');fs.writeFileSync(file,b);
  const digest=createHash('sha256').update(b).digest('hex');
  if(row.archive)assert.equal(digest,row.sha);
  const raw=execFileSync('pdftotext',['-layout','-enc','UTF-8',file,'-'],{encoding:'utf8',timeout:10000}),t=norm(raw);
  const has=s=>assert(t.includes(norm(s)),row.label+' missing '+s+' : '+t);
  const absent=s=>assert(!t.includes(norm(s)),row.label+' unexpectedly contains '+s);
  has(row.number);has(row.client);has('Test item');
  has(row.label==='native-proforma'?'FACTURE PROFORMA':row.label==='native-revision-undated'?'DEVIS':row.label.includes('correction')?'PROPOSITION DE RECTIFICATION':'FACTURE');
  if(row.label.startsWith('legacy-'))has('RECONSTRUCTION - PDF ORIGINAL INCONNU');
  else absent('RECONSTRUCTION - PDF ORIGINAL INCONNU');
  if(row.label==='legacy-unknown'){has('ISSUER CURRENT');assert.equal(row.share,false);}
  else if(row.label.startsWith('legacy-')){has('ISSUER HISTORICAL');absent('ISSUER CURRENT');}
  else has('ISSUER CURRENT');
  if(row.label.includes('undated')){has('COPIE NON DATÉE - NON JUSTIFICATIVE');has('Date : __________________');absent(row.date);}
  else {has(row.date);absent('COPIE NON DATÉE - NON JUSTIFICATIVE');}
  if(row.label.includes('correction'))has('PROPOSITION DE RECTIFICATION - NON ÉMISE');
  if(row.label==='native-revision-undated')has('RÉVISION COMMERCIALE - À VALIDER');
  if(row.label==='legacy-undated')has('BANK LEGACY');
  if(row.label==='legacy-cancelled'){has('ANNULÉ');assert.equal(row.share,false);}
  const expected=(row.label.includes('correction')||row.label==='native-revision-undated'?360:240)*(multi?60:1);
  has(new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(expected)+' MAD');
  if(multi){
   const pages=raw.split('\f').filter(p=>p.trim());
   assert(pages.length>=2,row.label+' did not paginate');assert.equal(pages.length,row.afterPages);assert(row.beforePages>=2);
   const bf=path.join(out,row.label+'-before.pdf');fs.writeFileSync(bf,Buffer.from(beforeBytes));const oldPages=execFileSync('pdftotext',['-layout','-enc','UTF-8',bf,'-'],{encoding:'utf8'}).split('\f').filter(p=>p.trim());assert.equal(oldPages.length,row.beforePages);
   const missing=row.label==='legacy-correction'?'RECONSTRUCTION - PDF ORIGINAL INCONNU':row.label.includes('undated')?'COPIE NON DATÉE - NON JUSTIFICATIVE':row.label==='native-proforma'?'Document commercial non définitif':null;
   if(missing)assert(!norm(oldPages[1]).includes(norm(missing)),row.label+' expected BEFORE gap');
   for(const [f,suffix] of [[bf,'before'],[file,'after']])execFileSync('pdftoppm',['-f','2','-l','2','-r','100','-png','-singlefile',f,path.join(out,row.label+'-'+suffix+'-p2')],{timeout:20000});
   for(const [index,page] of pages.entries()){
    const pt=norm(page),required=[row.number,'Page '+(index+1)+' / '+pages.length];
    if(row.label.startsWith('legacy-'))required.push('RECONSTRUCTION - PDF ORIGINAL INCONNU');
    if(row.label.includes('correction'))required.push('PROPOSITION DE RECTIFICATION - NON ÉMISE');
    if(row.label==='native-revision-undated')required.push('RÉVISION COMMERCIALE - À VALIDER');
    if(row.label.includes('undated')){required.push('COPIE NON DATÉE - NON JUSTIFICATIVE');assert(!pt.includes(norm(row.date)),row.label+' real date leaked on page '+(index+1))}
    if(row.label==='legacy-cancelled')required.push('ANNULÉ');
    if(row.label==='native-proforma')required.push('Document commercial non définitif - ne constitue pas une facture définitive ni une preuve de paiement.');
    for(const marker of required)assert(pt.includes(norm(marker)),row.label+' page '+(index+1)+' missing '+marker);
   }
   console.log('U4C_MULTIPAGE_CHECK',row.label,pages.length,digest);
  }
  reportRows.push({...meta,digest,text:raw});
 }
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({cases:reportRows,archiveCount:report.archiveCount,scope:multi?'Synthetic native archived and legacy reconstructed multipage PDFs; every page independently checked with Poppler. Physical share not tested.':'Synthetic native archived and legacy reconstructed PDFs, first-page marks and authorized service; not native OS share or per-page marking certification.'},null,2));
 console.log(multi?'U4C_MULTIPAGE_PASS':'U4B2B_MARKS_PASS',engine,reportRows.length);
}finally{await browser?.close();server.kill();if(multi)fs.rmSync(beforeFile,{force:true})}
