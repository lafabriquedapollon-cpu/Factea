import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {createServer} from 'vite';import {mkdir,writeFile} from 'node:fs/promises';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4179';assert(['chromium','webkit'].includes(engine));const server=await createServer({server:{host:'127.0.0.1',port:4179,strictPort:true}});let browser;
try{await server.listen();browser=await pw[engine].launch();const page=await browser.newPage(),errors=[],external=[];page.context().on('request',r=>{const url=r.url();if(/^https?:/i.test(url)&&!url.startsWith(origin+'/'))external.push(url)});page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.text().startsWith('SC_L10_'))console.log(m.text());});await page.context().route('**/*',r=>{if(!r.request().url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.request().method())){external.push(r.request().method()+' '+r.request().url());return r.abort();}if(r.request().url()===origin+'/sc16.html')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>SC DB16 lab</title>'});return r.continue();});await page.goto(origin+'/sc16.html');
const report=await page.evaluate(async()=>{
 const D=await import('/src/domain/documents.ts'),R=await import('/src/data/documentVersionRepository.ts'),B=await import('/src/data/backup.ts'),K=await import('/src/data/documentVersionBackup.ts'),L=await import('/src/data/release.ts'),X=await import('/src/data/archiveRepository.ts'),A=await import('/src/data/archiveBackup.ts'),S=await import('/src/data/reviewedRecord.ts'),C=await import('/src/data/encryptedBackup.ts'),E=await import('/src/domain/smartCalculator/demoExamples.ts'),Old=await import('/src/data/archiveLabRepository.ts'),New=await import('/src/data/simulationLabRepository.ts'),SB=await import('/src/data/simulationBackup.ts');
 const ok=(x,m)=>{if(!x)throw Error(m||'assertion')},reject=async f=>{try{await f()}catch{return}throw Error('expected rejection')},checks=[],check=async(name,f)=>{await f();checks.push(name);console.log('SC_L10_CHECK '+name)};
 const root='factea-docu-lab-u3c-sc16-'+crypto.randomUUID()+'-',name=root+'main',target=root+'restore',aborted=root+'aborted',seed=new R.DocumentVersionLabRepository(root+'seed'),now=new Date(),year=now.getFullYear(),password='synthetic-passphrase-16';
 const fixture=B.parseBackup({version:3,company:{...D.defaultCompany(year),name:'SC LAB',address:'Test',onboardingCompleted:true},documents:[],clients:[],catalog:[],counters:[],exportedAt:now.toISOString()});
 console.log('SC_L10_STAGE seed');await L.initializeDocumentVersionLab(fixture,seed);
 const issued=await seed.finalize({...D.newDocument('FACTURE',20),client:'CLIENT LAB',object:'SC',lines:[{id:crypto.randomUUID(),designation:'Test',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await seed.company());
 console.log('SC_L10_STAGE DB15 initialization');const core=await B.exportUnifiedBackup(seed);await X.initializeArchiveLab(K.documentVersionBackupWire(core.base,core.versions),name);console.log('SC_L10_STAGE DB15 initialized');const entry=A.archiveEntries(core).find(x=>x.entry.document.id===issued.id).entry;await X.archiveLabVersion(name,issued.id,1,S.recordSnapshot(entry),S.recordSnapshot(issued));
 console.log('SC_L10_STAGE migration');const before=await X.exportArchiveLab(name),original=A.archiveWireContent(before),review=await X.reviewSimulationMigration(name),bytes=await C.encryptArchiveBackup(before,password);
 await check('L11B non-lab target refused before DB access',async()=>{
  const forbidden='factea-sc-forbidden-'+crypto.randomUUID();await reject(()=>X.exportSimulationLab(forbidden));await reject(()=>X.initializeSimulationLab(forbidden,{}));await reject(()=>X.reviewSimulationMigration(forbidden));await reject(()=>X.reviewSimulationReconciliation(forbidden,'invalid',1,{}));await reject(()=>X.confirmSimulationReconciliation(forbidden,'invalid',1,{},{},true));
  ok(!(await indexedDB.databases()).some(d=>d.name===forbidden));console.log('SC_L10_SCOPE_FENCE_PASS');
 });
 await check('migration abort leaves DB15 intact',async()=>{await reject(()=>X.migrateSimulationLab(name,review,bytes,password,true));ok(A.archiveWireContent(await X.exportArchiveLab(name))===original);});
 await check('wrong password and stale review refuse',async()=>{const twin=root+'migration-twin';await X.initializeArchiveLab(before,twin);ok(A.archiveWireContent(await X.exportArchiveLab(twin))===original);await reject(()=>X.migrateSimulationLab(twin,review,bytes,password));ok(A.archiveWireContent(await X.exportArchiveLab(twin))===original);await reject(()=>X.migrateSimulationLab(name,review,bytes,'wrong'));await reject(()=>X.migrateSimulationLab(name,{...review,token:'wrong'},bytes,password));});
 await check('reviewed migration preserves original invoice and PDF',async()=>{const next=await X.migrateSimulationLab(name,review,bytes,password);ok(A.archiveWireContent(next.archive)===original);ok(next.simulations.revision===0);await reject(()=>X.exportArchiveLab(name));await reject(()=>new Old.ArchiveLabRepository(name).open());});
 const draft={title:'Simulation',kind:'IMPORT_DISTRIBUTION',values:E.templateValues('IMPORT_DISTRIBUTION'),price:'250',favorable:'275',adverse:'225',sourceText:''};
 await check('concurrent CAS single winner',async()=>{const a=await Promise.allSettled([X.mutateSimulationLab(name,0,{kind:'CREATE',id:'sim1',draft}),X.mutateSimulationLab(name,0,{kind:'CREATE',id:'sim1',draft})]);ok(a.filter(x=>x.status==='fulfilled').length===1);ok((await X.exportSimulationLab(name)).simulations.revision===1);});
 await check('abort and budget leave prior revision intact',async()=>{const cmd={kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft,price:'200'}};await reject(()=>X.mutateSimulationLab(name,1,cmd,50*1024*1024,true));await reject(()=>X.mutateSimulationLab(name,1,cmd,100));ok((await X.exportSimulationLab(name)).simulations.revision===1);});
 await check('validate and autosave immutable snapshot',async()=>{const v=await X.mutateSimulationLab(name,1,{kind:'VALIDATE',id:'sim1',expectedRevision:1,acknowledged:true,reviewedAt:'2026-12-07T09:00:00.000Z'});const old=v.simulations[0].versions[0].wire;const n=await X.mutateSimulationLab(name,2,{kind:'AUTOSAVE',id:'sim1',expectedRevision:1,draft:{...draft,price:'200'}});ok(n.simulations[0].versions[0].wire===old);});
 const full=await X.exportSimulationLab(name),encrypted=await C.encryptSimulationBackup(full,password);
 await check('V15 encrypted restore and old reader refusal',async()=>{await reject(()=>C.decryptArchiveImport(encrypted,password));await reject(()=>C.decryptSimulationBackup(encrypted,'wrong'));const bad=new Uint8Array(encrypted);bad[bad.length-1]^=1;await reject(()=>C.decryptSimulationBackup(bad,password));const decoded=await C.decryptSimulationBackup(encrypted,password);await reject(()=>X.initializeSimulationLab(aborted,decoded,true));const residue=(await indexedDB.databases()).find(d=>d.name===aborted);console.log('SC_L10_ABORT_RESIDUE '+JSON.stringify(residue??null));ok(!residue||residue.version===0,'Aborted initialization left committed schema');await reject(()=>X.exportSimulationLab(aborted));const restored=await X.initializeSimulationLab(target,decoded);ok(A.archiveWireContent(restored.archive)===original);ok(S.recordSnapshot(restored.simulations)===S.recordSnapshot(full.simulations));await reject(()=>X.initializeSimulationLab(target,decoded));});
 await check('read-only export and no missing DB creation',async()=>{await reject(()=>X.exportSimulationLab(root+'missing'));ok(!(await indexedDB.databases()).some(d=>d.name===root+'missing'));ok(A.archiveWireContent((await X.exportSimulationLab(name)).archive)===original);});
 const baseline=await X.exportSimulationLab(name),targetBefore=await X.exportSimulationLab(target);
 await check('existing target merge preserves local and incoming simulations',async()=>{
  await X.mutateSimulationLab(target,3,{kind:'CREATE',id:'sim2',draft:{...draft,title:'Incoming'}});
  const incoming=await X.exportSimulationLab(target),review=await X.reviewSimulationRestore(name,incoming);
  // Same local state, different valid incoming payload: neither a new source nor a different result
  // can inherit the prior explicit review. No source mutations are needed for this negative control.
  const changed=structuredClone(incoming),added=changed.simulations.simulations.find(s=>s.id==='sim2');added.draft.title='Incoming changed';
  const changedReview=await X.reviewSimulationRestore(name,changed);
  await reject(()=>X.restoreSimulationLab(name,changed,review));
  await reject(()=>X.restoreSimulationLab(name,incoming,{...review,incomingToken:changedReview.incomingToken}));
  await reject(()=>X.restoreSimulationLab(name,incoming,{...review,next:changedReview.next}));
  const unchanged=await X.exportSimulationLab(name);
  ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(baseline.simulations));ok(A.archiveWireContent(unchanged.archive)===A.archiveWireContent(baseline.archive));
  console.log('SC_L10_RESTORE_BINDING_PASS');
  await reject(()=>X.restoreSimulationLab(name,incoming,review,true));ok(S.recordSnapshot((await X.exportSimulationLab(name)).simulations)===S.recordSnapshot(baseline.simulations));
  const restored=await X.restoreSimulationLab(name,incoming,review);ok(restored.simulations.simulations.length===2);ok(A.archiveWireContent(restored.archive)===original);
  await reject(()=>X.restoreSimulationLab(name,incoming,review));
  const sameReview=await X.reviewSimulationRestore(name,incoming);ok(S.recordSnapshot(sameReview.expected.simulations)===S.recordSnapshot(sameReview.next.simulations));
 });
 await check('divergent draft merge is refused without overwrite',async()=>{
  await X.mutateSimulationLab(target,4,{kind:'AUTOSAVE',id:'sim1',expectedRevision:2,draft:{...draft,price:'199'}});
  const incoming=await X.exportSimulationLab(target);const prior=await X.exportSimulationLab(name);await reject(()=>X.reviewSimulationRestore(name,incoming));ok(S.recordSnapshot((await X.exportSimulationLab(name)).simulations)===S.recordSnapshot(prior.simulations));
 });
 await check('DB16 actual business finalization preserves SC and archive',async()=>{
  const repo=new New.SimulationLabRepository(name),prior=await X.exportSimulationLab(name);
  const doc=await repo.finalize({...D.newDocument('FACTURE',20),client:'CLIENT 2',object:'Second',lines:[{id:crypto.randomUUID(),designation:'Test 2',unit:'Pièce',quantity:1,unitPriceHT:300,vatRate:20,discountPercent:0}]},await repo.company());
  const next=await X.exportSimulationLab(name),parsed=await A.parseArchiveBackup(next.archive);
  ok(parsed.base.base.documents.some(d=>d.id===doc.id&&d.status==='FINALIZED'));ok(A.archiveEntries(parsed.base).some(e=>e.entry.document.id===doc.id));ok(S.recordSnapshot(next.simulations)===S.recordSnapshot(prior.simulations));ok(S.recordSnapshot(next.archive.archives)===S.recordSnapshot(prior.archive.archives));
  ok(SB.assertCombinedSimulationBudget(parsed.base,parsed.archives,next.simulations)===SB.assertSimulationBackupBudget(next),'Combined budget mismatch');
  await reject(()=>repo.transaction(['settings'],'readwrite',(tx,set)=>{tx.objectStore('smartCalculations').clear();set(undefined);}));
  const after=await X.exportSimulationLab(name);ok(S.recordSnapshot(after.simulations)===S.recordSnapshot(next.simulations));ok(A.archiveWireContent(after.archive)===A.archiveWireContent(next.archive));
 });
 await check('DB16 native archive creation read diffusion and cancellation fences',async()=>{
  const repo=new New.SimulationLabRepository(name),prior=await X.exportSimulationLab(name),parsed=await A.parseArchiveBackup(prior.archive);
  const doc=parsed.base.base.documents.find(d=>d.id!==issued.id&&d.status==='FINALIZED'),entry=A.archiveEntries(parsed.base).find(x=>x.entry.document.id===doc.id).entry;
  const e=S.recordSnapshot(entry),source=S.recordSnapshot(doc);
  ok(await X.readSimulationArchiveVersion(name,doc.id,1,e,source)===null,'Unexpected archive');
  await reject(()=>X.authorizeSimulationArchiveDiffusion(name,doc.id,entry,source,null));
  await reject(()=>X.archiveLabVersion(name,doc.id,1,e,source));
  await reject(()=>X.archiveSimulationVersion(name,doc.id,1,e,'stale'));
  const row=await X.archiveSimulationVersion(name,doc.id,1,e,source),same=await X.archiveSimulationVersion(name,doc.id,1,e,source),read=await X.readSimulationArchiveVersion(name,doc.id,1,e,source);
  ok(row.sha===same.sha&&row.sha===read.sha&&row.sha===await A.sha256(row.bytes));
  ok(S.recordSnapshot(Array.from(row.bytes))===S.recordSnapshot(Array.from(read.bytes)));
  await X.authorizeSimulationArchiveDiffusion(name,doc.id,entry,source,row.sha);
  await reject(()=>X.authorizeSimulationArchiveDiffusion(name,doc.id,entry,source,'invalid'));
  const after=await X.exportSimulationLab(name);ok(after.archive.archives.length===2);ok(S.recordSnapshot(after.simulations)===S.recordSnapshot(prior.simulations));
  const old=after.archive.archives.find(x=>x.id===prior.archive.archives[0].id);ok(S.recordSnapshot(old)===S.recordSnapshot(prior.archive.archives[0]));
  const canceled=await repo.cancel(doc.id,doc);await reject(()=>X.authorizeSimulationArchiveDiffusion(name,doc.id,entry,source,row.sha));await reject(()=>X.authorizeSimulationArchiveDiffusion(name,doc.id,entry,S.recordSnapshot(canceled),row.sha));
  const retained=await X.readSimulationArchiveVersion(name,doc.id,1,e,S.recordSnapshot(canceled));ok(retained.sha===row.sha,'Archive lost after cancellation');
  const latest=await X.exportSimulationLab(name);ok(S.recordSnapshot(latest.simulations)===S.recordSnapshot(prior.simulations));ok(latest.archive.archives.length===2);
  const v15=await C.decryptSimulationBackup(await C.encryptSimulationBackup(latest,password),password);ok(A.archiveWireContent(v15.archive)===A.archiveWireContent(latest.archive));
 });
 await check('L10B atomic quote and receipt survive deletion and encrypted recovery',async()=>{
  const qname=root+'quote',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(qname,source);
  let r=await X.exportSimulationLab(qname);r.simulations=await X.mutateSimulationLab(qname,r.simulations.revision,{kind:'CREATE',id:'quoteSource',draft});
  await X.mutateSimulationLab(qname,r.simulations.revision,{kind:'VALIDATE',id:'quoteSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const prior=await X.exportSimulationLab(qname),base=(await A.parseArchiveBackup(prior.archive)).base.base,client=base.clients[0],req={operationId:'quote1',clientId:client.id,clientName:client.company.trim()||client.name.trim(),object:'Devis simulé',lines:[{sourceLine:'LOT',designation:'Lot fictif',vatPercent:'20'}]};
  const review=await X.reviewSimulationQuote(qname,'quoteSource',1,req);
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,req,review,false));
  const changed=structuredClone(review);changed.document.lines[0].unitPriceHT=1;await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,req,changed,true));
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,req,review,true,50*1024*1024,true));
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,req,review,true,100));
  const unchanged=await X.exportSimulationLab(qname);ok(A.archiveWireContent(unchanged.archive)===A.archiveWireContent(prior.archive));ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(prior.simulations));
  const results=await Promise.allSettled([X.createSimulationQuote(qname,'quoteSource',1,req,review,true),X.createSimulationQuote(qname,'quoteSource',1,req,review,true)]);
  ok(results.filter(v=>v.status==='fulfilled'&&v.value.kind==='CREATED').length===1,'Duplicate quote creation');
  const repeat=await X.createSimulationQuote(qname,'quoteSource',1,req,review,true);ok(repeat.kind==='ALREADY_APPLIED');
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,{...req,object:'Substitution'},review,true));
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,{...req,lines:[{...req.lines[0],vatPercent:'0'}]},review,true));
  await reject(()=>X.createSimulationQuote(qname,'quoteSource',1,req,changed,true));
  const after=await X.exportSimulationLab(qname),parsed=await A.parseArchiveBackup(after.archive),quote=parsed.base.base.documents.find(d=>d.id===review.document.id);
  ok(S.recordSnapshot(quote)===S.recordSnapshot(review.document));ok(quote.status==='DRAFT'&&quote.number===''&&quote.payments.length===0);ok(after.simulations.quoteReceipts.length===1);
  ok(S.recordSnapshot(parsed.base.base.counters)===S.recordSnapshot(base.counters));ok(S.recordSnapshot(after.archive.archives)===S.recordSnapshot(prior.archive.archives));ok(S.recordSnapshot(parsed.base.base.documents.filter(d=>d.id!==quote.id))===S.recordSnapshot(base.documents));
  const repo=new New.SimulationLabRepository(qname);await repo.deleteDraft(quote.id,quote);
  const deleted=await X.exportSimulationLab(qname);ok(deleted.simulations.quoteReceipts.length===1);ok(!(await A.parseArchiveBackup(deleted.archive)).base.base.documents.some(d=>d.id===quote.id));
  const recovered=await C.decryptSimulationBackup(await C.encryptSimulationBackup(deleted,password),password),destination=root+'quote-recovery';await X.initializeSimulationLab(destination,recovered);
  const again=await X.createSimulationQuote(destination,'quoteSource',1,req,review,true);ok(again.kind==='ALREADY_APPLIED');ok(!(await A.parseArchiveBackup((await X.exportSimulationLab(destination)).archive)).base.base.documents.some(d=>d.id===quote.id));
  console.log('SC_L10_QUOTE_RECEIPT_PASS');
 });
 await check('L10B atomic catalogue receipt survives deletion and encrypted recovery',async()=>{
  const cname=root+'catalog',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  let r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'catalogSource',draft});
  await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'catalogSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const prior=await X.exportSimulationLab(cname),base=(await A.parseArchiveBackup(prior.archive)).base.base,req={operationId:'item1',sourceLine:'LOT',designation:'Article SC unique',vatPercent:'7'};
  const review=await X.reviewSimulationCatalog(cname,'catalogSource',1,req);
  const collisionReq={...req,operationId:'itemCollision',designation:'Article SC unique'};
  const collisionReview=await X.reviewSimulationCatalog(cname,'catalogSource',1,collisionReq);
  const staleReq={...req,operationId:'itemStale',designation:'Article SC obsolete'};
  const staleReview=await X.reviewSimulationCatalog(cname,'catalogSource',1,staleReq);
  await reject(()=>X.reviewSimulationCatalog(cname,'catalogSource',1,{...req,designation:base.catalog[0].designation.toUpperCase()}));
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,req,review,false));
  const altered=structuredClone(review);altered.item.lastUnitPriceHT=1;
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,req,altered,true));
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,req,review,true,50*1024*1024,true));
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,req,review,true,100));
  const unchanged=await X.exportSimulationLab(cname);ok(A.archiveWireContent(unchanged.archive)===A.archiveWireContent(prior.archive));ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(prior.simulations));
  const race=await Promise.allSettled([X.createSimulationCatalog(cname,'catalogSource',1,req,review,true),X.createSimulationCatalog(cname,'catalogSource',1,req,review,true)]);
  ok(race.filter(x=>x.status==='fulfilled'&&x.value.kind==='CREATED').length===1,'Duplicate catalogue creation');
  const retry=await X.createSimulationCatalog(cname,'catalogSource',1,req,review,true);ok(retry.kind==='ALREADY_APPLIED');
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,{...req,vatPercent:'0'},review,true));
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,req,altered,true));
  await reject(()=>X.reviewSimulationCatalog(cname,'catalogSource',1,{...req,operationId:'item2'}));
  const after=await X.exportSimulationLab(cname),parsed=(await A.parseArchiveBackup(after.archive)).base.base,item=parsed.catalog.find(c=>c.id===review.item.id);
  ok(item&&item.lastUnitPriceHT===250&&item.unit==='kg'&&item.vatRate===7&&item.usageCount===0);
  ok(S.recordSnapshot({...item,updatedAt:review.item.updatedAt})===S.recordSnapshot(review.item));
  ok(S.recordSnapshot({...parsed,catalog:parsed.catalog.filter(c=>c.id!==item.id),exportedAt:base.exportedAt})===S.recordSnapshot(base),'Unrelated business delta');
  ok(S.recordSnapshot(after.archive.archives)===S.recordSnapshot(prior.archive.archives));ok(after.simulations.catalogReceipts.length===1);
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,collisionReq,collisionReview,true));
  const beforeEdit=await X.exportSimulationLab(cname);
  await X.mutateSimulationLab(cname,beforeEdit.simulations.revision,{kind:'AUTOSAVE',id:'catalogSource',expectedRevision:1,draft:{...draft,price:'251'}});
  await reject(()=>X.createSimulationCatalog(cname,'catalogSource',1,staleReq,staleReview,true));
  ok((await X.createSimulationCatalog(cname,'catalogSource',1,req,review,true)).kind==='ALREADY_APPLIED');
  const repo=new New.SimulationLabRepository(cname);await repo.removeMemory('catalog',item.id,item);
  const deleted=await X.exportSimulationLab(cname);ok(deleted.simulations.catalogReceipts.length===1);
  const recovered=await C.decryptSimulationBackup(await C.encryptSimulationBackup(deleted,password),password),destination=root+'catalog-recovery';await X.initializeSimulationLab(destination,recovered);
  const again=await X.createSimulationCatalog(destination,'catalogSource',1,req,review,true);ok(again.kind==='ALREADY_APPLIED');
  ok(!(await A.parseArchiveBackup((await X.exportSimulationLab(destination)).archive)).base.base.catalog.some(c=>c.id===item.id));
  console.log('SC_L10_CATALOG_RECEIPT_PASS');
 });
 await check('L10B R20 estimated cost rate and receipt are atomic and encrypted',async()=>{
  const cname=root+'r20',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const costs=await import('/src/data/costRegistry.ts'),repo=new New.SimulationLabRepository(cname),today=new Date().toISOString().slice(0,10),at=new Date().toISOString();
  const item={id:'r20item',designation:'Article R20',unit:'kg',lastUnitPriceHT:250,vatRate:20,usageCount:0,createdAt:at,updatedAt:at};
  await repo.saveItem(item,null);
  const r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'costSource',draft});
  await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'costSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const req={operationId:'cost1',articleId:item.id,effectiveDate:today};
  await reject(()=>X.reviewSimulationCost(cname,'costSource',1,req));
  await costs.mutateCosts(repo,await costs.readCostWorkspace(repo),{kind:'ENABLE',enabled:true});
  await reject(()=>X.reviewSimulationCost(cname,'costSource',1,{...req,articleId:'missing'}));
  await reject(()=>X.reviewSimulationCost(cname,'costSource',1,{...req,effectiveDate:'2026-01-01'}));
  const prior=await X.exportSimulationLab(cname),review=await X.reviewSimulationCost(cname,'costSource',1,req),old=await costs.readCostWorkspace(repo);
  await reject(()=>X.createSimulationCost(cname,'costSource',1,req,review,false));
  const altered=structuredClone(review);altered.plan.rate.certainty='CONFIRMED';
  await reject(()=>X.createSimulationCost(cname,'costSource',1,req,altered,true));
  await reject(()=>X.createSimulationCost(cname,'costSource',1,req,review,true,50*1024*1024,true));
  await reject(()=>X.createSimulationCost(cname,'costSource',1,req,review,true,100));
  const unchanged=await X.exportSimulationLab(cname);ok(A.archiveWireContent(unchanged.archive)===A.archiveWireContent(prior.archive));ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(prior.simulations));
  const race=await Promise.allSettled([X.createSimulationCost(cname,'costSource',1,req,review,true),X.createSimulationCost(cname,'costSource',1,req,review,true)]);
  ok(race.filter(v=>v.status==='fulfilled'&&v.value.kind==='CREATED').length===1,'Duplicate cost rate');
  ok((await X.createSimulationCost(cname,'costSource',1,req,review,true)).kind==='ALREADY_APPLIED');
  await reject(()=>X.createSimulationCost(cname,'costSource',1,{...req,articleId:'missing'},review,true));
  const after=await X.exportSimulationLab(cname),w=await costs.readCostWorkspace(repo),rate=w.registry.history.rates.at(-1);
  ok(rate.unitCostCents===18000&&rate.certainty==='ESTIMATED'&&rate.unit==='kg'&&rate.articleId===item.id&&rate.id==='sc-rate-cost1');
  ok(w.registry.history.rates.length===old.registry.history.rates.length+1&&w.registry.revision===old.registry.revision+1);
  const base=(await A.parseArchiveBackup(prior.archive)).base.base,next=(await A.parseArchiveBackup(after.archive)).base.base;
  ok(S.recordSnapshot({...next,costs:base.costs,exportedAt:base.exportedAt})===S.recordSnapshot(base),'Unrelated R20 delta');
  ok(S.recordSnapshot(after.archive.archives)===S.recordSnapshot(prior.archive.archives)&&after.simulations.costReceipts.length===1);
  const destination=root+'r20-recovery';await X.initializeSimulationLab(destination,await C.decryptSimulationBackup(await C.encryptSimulationBackup(after,password),password));
  ok((await X.createSimulationCost(destination,'costSource',1,req,review,true)).kind==='ALREADY_APPLIED');
  ok(S.recordSnapshot((await costs.readCostWorkspace(new New.SimulationLabRepository(destination))).registry)===S.recordSnapshot(w.registry));
  console.log('SC_L10_COST_RECEIPT_PASS');
 });
 await check('L10B R21 real stock context read only with known and unknown values',async()=>{
  const cname=root+'r21',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const stock=await import('/src/data/businessState.ts'),repo=new New.SimulationLabRepository(cname),at=new Date().toISOString(),today=at.slice(0,10);
  const item={id:'r21item',designation:'Article R21',unit:'kg',lastUnitPriceHT:250,vatRate:20,usageCount:0,createdAt:at,updatedAt:at};
  await repo.saveItem(item,null);
  const r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'stockSource',draft});
  await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'stockSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const req={articleId:item.id,sourceLine:'LOT'};
  await reject(()=>X.reviewSimulationStockContext(cname,'stockSource',1,req));
  let s=await stock.readBusinessState(repo);
  s=await stock.mutateBusinessProfile(repo,s.profile.revision,s.stock.revision,{kind:'CONFIGURE',activity:'TRADE',activityDetail:'',stockEnabled:true});
  s=await stock.mutateBusinessProfile(repo,s.profile.revision,s.stock.revision,{kind:'CLASSIFY',articleId:item.id,itemType:'PRODUCT_TRACKED'});
  const empty=await X.reviewSimulationStockContext(cname,'stockSource',1,req);
  ok(empty.actual.quantityMilli===null&&empty.actual.valuationStatus==='NO_HISTORY');
  let w=await stock.mutateStockValue(repo,await stock.readStockValueWorkspace(repo),{kind:'ACTIVATE'},today);
  w=await stock.mutateStockValue(repo,w,{kind:'MOVE',movement:{kind:'OPENING',id:'open',articleId:item.id,date:today,quantityMilli:5000,reason:'Synthetic inventory'},cost:{kind:'UNKNOWN',reason:'No proof'}},today);
  const unknown=await X.reviewSimulationStockContext(cname,'stockSource',1,req);
  ok(unknown.actual.quantityMilli===5000&&unknown.actual.valueCents===null&&unknown.actual.valuationStatus==='UNKNOWN');
  await reject(()=>X.confirmSimulationStockContext(cname,'stockSource',1,req,empty,true));
  w=await stock.mutateStockValue(repo,w,{kind:'CHECKPOINT',id:'checkpoint',articleId:item.id,quantityMilli:5000,proof:{totalCents:60000,certainty:'CONFIRMED',reference:'Synthetic independent inventory proof',reason:'Synthetic checkpoint'}},today);
  const before=await X.exportSimulationLab(cname),known=await X.reviewSimulationStockContext(cname,'stockSource',1,req);
  ok(known.actual.quantityMilli===5000&&known.actual.valueCents===60000&&known.actual.valuationStatus==='CONFIRMED'&&known.planned.economicCostMinor==='144000'&&known.planned.quantity==='8');
  await reject(()=>X.confirmSimulationStockContext(cname,'stockSource',1,req,unknown,true));
  await reject(()=>X.confirmSimulationStockContext(cname,'stockSource',1,req,known,false));
  ok(S.recordSnapshot(await X.confirmSimulationStockContext(cname,'stockSource',1,req,known,true))===S.recordSnapshot(known));
  const twin=root+'stock-twin';await X.initializeSimulationLab(twin,before);await reject(()=>X.confirmSimulationStockContext(twin,'stockSource',1,req,known,true));
  const after=await X.exportSimulationLab(cname);ok(A.archiveWireContent(after.archive)===A.archiveWireContent(before.archive));ok(S.recordSnapshot(after.simulations)===S.recordSnapshot(before.simulations));
  console.log('SC_L10_STOCK_CONTEXT_PASS');
 });
 await check('L10B project creation receipt atomic, reviewed and encrypted',async()=>{
  const cname=root+'projects',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const projects=await import('/src/data/projectRegistry.ts'),repo=new New.SimulationLabRepository(cname);
  const r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'projectSource',draft});
  await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'projectSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  let w=await projects.readProjectWorkspace(repo);const client=w.clients[0],req={operationId:'project1',clientId:client.id,clientName:client.company.trim()||client.name.trim(),title:'Dossier SC unique',description:'Simulation explicitement revue'};
  await reject(()=>X.reviewSimulationProject(cname,'projectSource',1,req));
  await projects.mutateProjects(repo,w.registry.revision,{kind:'ENABLE',enabled:true});
  await reject(()=>X.reviewSimulationProject(cname,'projectSource',1,{...req,clientName:'Different'}));
  const prior=await X.exportSimulationLab(cname),review=await X.reviewSimulationProject(cname,'projectSource',1,req),old=await projects.readProjectWorkspace(repo);
  const duplicateReq={...req,operationId:'project2',title:'DOSSIER SC UNIQUE'},duplicateReview=await X.reviewSimulationProject(cname,'projectSource',1,duplicateReq);
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,req,review,false));
  const altered=structuredClone(review);altered.plan.estimates.revenueMinor='1';
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,req,altered,true));
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,req,review,true,50*1024*1024,true));
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,req,review,true,100));
  const unchanged=await X.exportSimulationLab(cname);ok(A.archiveWireContent(unchanged.archive)===A.archiveWireContent(prior.archive));ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(prior.simulations));
  const race=await Promise.allSettled([X.createSimulationProject(cname,'projectSource',1,req,review,true),X.createSimulationProject(cname,'projectSource',1,req,review,true)]);
  ok(race.filter(v=>v.status==='fulfilled'&&v.value.kind==='CREATED').length===1,'Duplicate project');
  ok((await X.createSimulationProject(cname,'projectSource',1,req,review,true)).kind==='ALREADY_APPLIED');
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,{...req,title:'Different'},review,true));
  await reject(()=>X.createSimulationProject(cname,'projectSource',1,duplicateReq,duplicateReview,true));
  const after=await X.exportSimulationLab(cname);w=await projects.readProjectWorkspace(repo);const project=w.registry.state.projects.find(p=>p.id===review.plan.project.id);
  ok(project&&project.clientId===client.id&&project.status==='OPEN'&&project.title===req.title&&project.description===req.description);
  ok(w.registry.revision===old.registry.revision+1&&w.registry.state.projects.length===old.registry.state.projects.length+1&&S.recordSnapshot(w.registry.state.links)===S.recordSnapshot(old.registry.state.links));
  const base=(await A.parseArchiveBackup(prior.archive)).base.base,next=(await A.parseArchiveBackup(after.archive)).base.base;
  ok(S.recordSnapshot({...next,projects:base.projects,exportedAt:base.exportedAt})===S.recordSnapshot(base),'Unrelated project delta');
  ok(S.recordSnapshot(after.archive.archives)===S.recordSnapshot(prior.archive.archives)&&after.simulations.projectReceipts.length===1);
  await projects.mutateProjects(repo,w.registry.revision,{kind:'PROJECT',command:{kind:'STATUS',id:project.id,status:'ARCHIVED'}});
  const archived=await X.exportSimulationLab(cname),destination=root+'projects-recovery';await X.initializeSimulationLab(destination,await C.decryptSimulationBackup(await C.encryptSimulationBackup(archived,password),password));
  ok((await X.createSimulationProject(destination,'projectSource',1,req,review,true)).kind==='ALREADY_APPLIED');
  ok((await projects.readProjectWorkspace(new New.SimulationLabRepository(destination))).registry.state.projects.find(p=>p.id===project.id).status==='ARCHIVED');
  console.log('SC_L10_PROJECT_RECEIPT_PASS');
 });
 await check('L10B mixed receipts survive fresh and reviewed existing restore without duplicate writes',async()=>{
  const cname=root+'mixed',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const costs=await import('/src/data/costRegistry.ts'),projects=await import('/src/data/projectRegistry.ts'),repo=new New.SimulationLabRepository(cname),today=new Date().toISOString().slice(0,10);
  const R=await import('/src/domain/smartCalculator/registry.ts');
  await costs.mutateCosts(repo,await costs.readCostWorkspace(repo),{kind:'ENABLE',enabled:true});
  const initial=await projects.readProjectWorkspace(repo),client=initial.clients[0];await projects.mutateProjects(repo,initial.registry.revision,{kind:'ENABLE',enabled:true});
  const r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'mixedSource',draft});
  await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'mixedSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const prior=await X.exportSimulationLab(cname);
  const twin=root+'mixed-twin';await X.initializeSimulationLab(twin,prior);
  const cq={operationId:'mixCatalog',sourceLine:'LOT',designation:'Article mixte SC',vatPercent:'20'},cr=await X.reviewSimulationCatalog(cname,'mixedSource',1,cq);
  await reject(()=>X.createSimulationCatalog(twin,'mixedSource',1,cq,cr,true));
  await X.createSimulationCatalog(cname,'mixedSource',1,cq,cr,true);
  await X.createSimulationCatalog(twin,'mixedSource',1,cq,await X.reviewSimulationCatalog(twin,'mixedSource',1,cq),true);
  const kq={operationId:'mixCost',articleId:cr.item.id,effectiveDate:today},kr=await X.reviewSimulationCost(cname,'mixedSource',1,kq);
  const costTwin=root+'cost-twin';await X.initializeSimulationLab(costTwin,await X.exportSimulationLab(cname));
  await reject(()=>X.createSimulationCost(costTwin,'mixedSource',1,kq,kr,true));
  await X.createSimulationCost(cname,'mixedSource',1,kq,kr,true);
  const clientName=client.company.trim()||client.name.trim(),qq={operationId:'mixQuote',clientId:client.id,clientName,object:'Devis mixte SC',lines:[{sourceLine:'LOT',designation:'Lot',vatPercent:'20'}]},qr=await X.reviewSimulationQuote(cname,'mixedSource',1,qq);
  const quoteTwin=root+'quote-twin';await X.initializeSimulationLab(quoteTwin,await X.exportSimulationLab(cname));
  await reject(()=>X.createSimulationQuote(quoteTwin,'mixedSource',1,qq,qr,true));
  await X.createSimulationQuote(cname,'mixedSource',1,qq,qr,true);
  const pq={operationId:'mixProject',clientId:client.id,clientName,title:'Dossier mixte SC',description:'Dossier sans ecriture comptable'},pr=await X.reviewSimulationProject(cname,'mixedSource',1,pq);
  const projectTwin=root+'project-twin';await X.initializeSimulationLab(projectTwin,await X.exportSimulationLab(cname));
  await reject(()=>X.createSimulationProject(projectTwin,'mixedSource',1,pq,pr,true));
  await X.createSimulationProject(cname,'mixedSource',1,pq,pr,true);
  const full=await X.exportSimulationLab(cname),s=full.simulations;
  ok(s.revision===prior.simulations.revision+4&&s.quoteReceipts.length===1&&s.catalogReceipts.length===1&&s.costReceipts.length===1&&s.projectReceipts.length===1);
  ok(S.recordSnapshot(full.archive.archives)===S.recordSnapshot(prior.archive.archives));
  const now=new Date().toISOString(),badRate=R.appendCostReceipt(s,s.revision,{operationId:'orphanRate',simulationId:'mixedSource',simulationRevision:1,rateId:'sc-rate-orphanRate',reviewSha256:'a'.repeat(64),createdAt:now});
  const badProject=R.appendProjectReceipt(s,s.revision,{operationId:'orphanProject',simulationId:'mixedSource',simulationRevision:1,projectId:'sc-project-orphanProject',reviewSha256:'a'.repeat(64),createdAt:now});
  await reject(()=>SB.parseSimulationBackup({...full,simulations:badRate}));await reject(()=>SB.parseSimulationBackup({...full,simulations:badProject}));
  await reject(()=>X.initializeSimulationLab(root+'orphan', {...full,simulations:badRate}));
  ok(!(await indexedDB.databases()).some(d=>d.name===root+'orphan'));
  const encrypted=await C.encryptSimulationBackup(full,password),decoded=await C.decryptSimulationBackup(encrypted,password);
  for(const [target,existing] of [[root+'mixed-fresh',false],[root+'mixed-existing',true]]){
   if(existing){await X.initializeSimulationLab(target,prior);const reviewed=await X.reviewSimulationRestore(target,decoded);await X.restoreSimulationLab(target,decoded,reviewed);}
   else await X.initializeSimulationLab(target,decoded);
   const restored=await X.exportSimulationLab(target);
   ok(S.recordSnapshot(restored.simulations)===S.recordSnapshot(s)&&A.archiveWireContent(restored.archive)===A.archiveWireContent(full.archive));
   for(const result of [
    await X.createSimulationCatalog(target,'mixedSource',1,cq,cr,true),
    await X.createSimulationCost(target,'mixedSource',1,kq,kr,true),
    await X.createSimulationQuote(target,'mixedSource',1,qq,qr,true),
    await X.createSimulationProject(target,'mixedSource',1,pq,pr,true)
   ])ok(result.kind==='ALREADY_APPLIED');
   const after=await X.exportSimulationLab(target);ok(S.recordSnapshot(after.simulations)===S.recordSnapshot(restored.simulations)&&A.archiveWireContent(after.archive)===A.archiveWireContent(restored.archive));
  }
  console.log('SC_L10_MIXED_RECEIPTS_PASS');
 });
 await check('L10C native and CSV import review exact file, new drafts only, encrypted recovery',async()=>{
  const cname=root+'portable',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const P=await import('/src/domain/smartCalculator/portable.ts');
  const native=P.exportNativeSnapshot(source.simulations,'sim1',1),csv=P.exportAssumptionsCsv(source.simulations,'sim1',1);
  ok(await P.readPortableFile(new Blob([native]))===native);ok(P.reviewAssumptionsCsv(csv).status==='READY_FOR_REVIEW');
  const n=await X.reviewSimulationFile(cname,'nativeCopy','NATIVE',native),oldCsv=await X.reviewSimulationFile(cname,'csvCopy','CSV',csv);
  const twin=root+'portable-twin';await X.initializeSimulationLab(twin,source);
  await reject(()=>X.importSimulationFile(twin,'nativeCopy','NATIVE',native,n,true));
  await reject(()=>X.importSimulationFile(twin,'csvCopy','CSV',csv,oldCsv,true));
  const restoreReview=await X.reviewSimulationRestore(cname,source);await reject(()=>X.restoreSimulationLab(twin,source,restoreReview));
  ok(S.recordSnapshot((await X.exportSimulationLab(twin)).simulations)===S.recordSnapshot(source.simulations));
  await reject(()=>X.importSimulationFile(cname,'nativeCopy','NATIVE',native,n,false));
  await reject(()=>X.importSimulationFile(cname,'nativeCopy','NATIVE',native+' ',n,true));
  await reject(()=>X.importSimulationFile(cname,'nativeCopy','NATIVE',native,{...n,fileSha256:'a'.repeat(64)},true));
  await reject(()=>X.importSimulationFile(cname,'nativeCopy','NATIVE',native,n,true,50*1024*1024,true));
  await reject(()=>X.importSimulationFile(cname,'nativeCopy','NATIVE',native,n,true,100));
  const unchanged=await X.exportSimulationLab(cname);ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(source.simulations)&&A.archiveWireContent(unchanged.archive)===A.archiveWireContent(source.archive));
  const race=await Promise.allSettled([X.importSimulationFile(cname,'nativeCopy','NATIVE',native,n,true),X.importSimulationFile(cname,'nativeCopy','NATIVE',native,n,true)]);
  ok(race.filter(x=>x.status==='fulfilled').length===1,'Duplicate file import');
  await reject(()=>X.importSimulationFile(cname,'csvCopy','CSV',csv,oldCsv,true));
  const c=await X.reviewSimulationFile(cname,'csvCopy','CSV',csv);
  await reject(()=>X.importSimulationFile(cname,'csvCopy','CSV',csv.replace('"8"','"7"'),c,true));
  await X.importSimulationFile(cname,'csvCopy','CSV',csv,c,true);
  const after=await X.exportSimulationLab(cname),fresh=after.simulations.simulations.filter(s=>['nativeCopy','csvCopy'].includes(s.id));
  ok(after.simulations.revision===source.simulations.revision+2&&fresh.length===2&&fresh.every(s=>s.versions.length===0&&s.draft.price==='250'));
  ok(fresh.find(s=>s.id==='nativeCopy').draft.sourceText.includes(n.fileSha256)&&fresh.find(s=>s.id==='csvCopy').draft.sourceText.includes(c.fileSha256));
  ok(S.recordSnapshot(after.simulations.simulations.filter(s=>!['nativeCopy','csvCopy'].includes(s.id)))===S.recordSnapshot(source.simulations.simulations));
  ok(A.archiveWireContent(after.archive)===A.archiveWireContent(source.archive));
  const dest=root+'portable-recovery';await X.initializeSimulationLab(dest,await C.decryptSimulationBackup(await C.encryptSimulationBackup(after,password),password));
  ok(S.recordSnapshot((await X.exportSimulationLab(dest)).simulations)===S.recordSnapshot(after.simulations));
  console.log('SC_L10_PORTABLE_PASS');
 });
 await check('L10C XLSX strict real file roundtrip and reviewed isolated import',async()=>{
  const cname=root+'xlsx',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const F=await import('/src/data/simulationXlsxFile.ts'),codec=await import('/vendor/xlsx-YQ4lDkt_.js'),P=await import('/src/domain/smartCalculator/portable.ts');
  const file=await F.exportSimulationXlsx(source.simulations,'sim1',1),p=await F.readSimulationXlsx(file);
  ok(p.review.status==='READY_FOR_REVIEW'&&p.review.draft.price==='250'&&p.review.draft.values.qtyOut==='8');
  const rows=P.readCsvRows(P.exportAssumptionsCsv(source.simulations,'sim1',1));
  const make=change=>{const wb=codec.utils.book_new(),ws=codec.utils.aoa_to_sheet(rows);change(ws,wb);codec.utils.book_append_sheet(wb,ws,'SC');return new Blob([codec.write(wb,{bookType:'xlsx',type:'array',compression:true})]);};
  await reject(()=>F.readSimulationXlsx(make(ws=>{ws.C4={t:'s',v:'text:cached',f:'1+1'}})));
  await reject(()=>F.readSimulationXlsx(make(ws=>{ws.C4={t:'n',v:2}})));
  await reject(()=>F.readSimulationXlsx(make(ws=>{ws.C4.l={Target:'https://example.invalid/'};})));
  const review=await X.reviewSimulationWorkbook(cname,'xlsxCopy',file);
  const twin=root+'xlsx-twin';await X.initializeSimulationLab(twin,source);await reject(()=>X.importSimulationWorkbook(twin,'xlsxCopy',file,review,true));
  ok(S.recordSnapshot((await X.exportSimulationLab(twin)).simulations)===S.recordSnapshot(source.simulations));
  const changed=make(ws=>{ws.C4.v='text:Autre titre';});
  await reject(()=>X.importSimulationWorkbook(cname,'xlsxCopy',changed,review,true));
  await reject(()=>X.importSimulationWorkbook(cname,'xlsxCopy',file,review,false));
  await reject(()=>X.importSimulationWorkbook(cname,'xlsxCopy',file,review,true,50*1024*1024,true));
  const unchanged=await X.exportSimulationLab(cname);ok(S.recordSnapshot(unchanged.simulations)===S.recordSnapshot(source.simulations));
  const next=await X.importSimulationWorkbook(cname,'xlsxCopy',file,review,true),draft=next.simulations.find(s=>s.id==='xlsxCopy');
  ok(draft.versions.length===0&&draft.draft.sourceText.includes('SC IMPORT XLSX SHA-256 '+p.fileSha256));
  const after=await X.exportSimulationLab(cname);ok(A.archiveWireContent(after.archive)===A.archiveWireContent(source.archive));
  console.log('SC_L10_XLSX_PASS');console.log('SC_L10_DESTINATION_BINDING_PASS');
 });
 let reconciliation;
 await check('L10D reviewed real invoice expense reconciliation is read only and module guarded',async()=>{
  const cname=root+'reconciliation',source=await X.exportSimulationLab(name);await X.initializeSimulationLab(cname,source);
  const repo=new New.SimulationLabRepository(cname),led=await import('/src/data/expenseLedger.ts'),mod=await import('/src/data/moduleSettings.ts');
  let r=await X.mutateSimulationLab(cname,source.simulations.revision,{kind:'CREATE',id:'reconcileSource',draft});
  r=await X.mutateSimulationLab(cname,r.revision,{kind:'VALIDATE',id:'reconcileSource',expectedRevision:1,reviewedAt:'2026-12-07T09:00:00.000Z',acknowledged:true});
  const day='2026-12-01',asOf=D.localDate(),fixtureDate=new Date('2026-12-01T12:00:00.000Z');
  ok(asOf>=day,'synthetic fixture date not reached');
  const inv=await repo.finalize({...D.newDocument('FACTURE',0,'',fixtureDate),client:'CLIENT RECONCILIATION FICTIF',object:'SC rapprochement',date:day,lines:[{id:crypto.randomUUID(),designation:'Lot fictif',unit:'kg',quantity:1,unitPriceHT:2100,vatRate:0,discountPercent:0}]},await repo.company());
  let l=await led.readLedger(repo);
  l=await led.mutateLedger(repo,l.revision,{kind:'expense',expense:{id:'reconGoods',date:day,label:'Lot fictif',category:'PURCHASE',supplierId:'',supplierName:'',reference:'',status:'RECORDED',totalCents:95000,htCents:95000,payments:[]}});
  l=await led.mutateLedger(repo,l.revision,{kind:'pay',id:'reconGoods',payment:{id:'reconPay',date:day,amountCents:50000,method:'BANK_TRANSFER'}});
  const req={asOf,mappings:[{postId:'REVENUE:LOT',complete:false,records:[{id:inv.id,basis:'INVOICED_HT',evidence:'Association fictive explicite'}]},{postId:'SOURCE:g',complete:false,records:[{id:'reconGoods',basis:'TTC',evidence:'Coût fictif explicitement revu'}]}],cashCoverageReviewed:false};
  const prior=await X.exportSimulationLab(cname),review=await X.reviewSimulationReconciliation(cname,'reconcileSource',1,req),p=review.plan;
  ok(p.rows.find(x=>x.id==='REVENUE:LOT').observedMinor==='210000'&&p.rows.find(x=>x.id==='SOURCE:g').observedMinor==='95000');
  ok(p.totals.profit.actualMinor===null&&p.cash.observedSelectedClosingMinor==='-50000'&&p.cash.deltaClosingMinor===null&&p.sync==='NOT_IMPLEMENTED');
  await reject(()=>X.confirmSimulationReconciliation(cname,'reconcileSource',1,req,review,false));
  ok(S.recordSnapshot(await X.confirmSimulationReconciliation(cname,'reconcileSource',1,req,review,true))===S.recordSnapshot(review));
  const twin=root+'reconciliation-twin';await X.initializeSimulationLab(twin,prior);await reject(()=>X.confirmSimulationReconciliation(twin,'reconcileSource',1,req,review,true));
  const sameAfter=await X.exportSimulationLab(cname);ok(A.archiveWireContent(sameAfter.archive)===A.archiveWireContent(prior.archive)&&S.recordSnapshot(sameAfter.simulations)===S.recordSnapshot(prior.simulations));
  await repo.payment(inv.id,{amount:1000,date:day,method:'BANK_TRANSFER'},inv);
  await reject(()=>X.confirmSimulationReconciliation(cname,'reconcileSource',1,req,review,true));
  const paid=await X.reviewSimulationReconciliation(cname,'reconcileSource',1,req);ok(paid.plan.cash.observedSelectedClosingMinor==='50000'&&paid.workspaceSha256!==review.workspaceSha256);
  let module=await mod.readModuleReview(repo);await mod.mutateModuleSettings(repo,module,{id:'expenses',enabled:false});
  await reject(()=>X.reviewSimulationReconciliation(cname,'reconcileSource',1,req));await reject(()=>X.confirmSimulationReconciliation(cname,'reconcileSource',1,req,paid,true));
  const off=await X.exportSimulationLab(cname);ok(S.recordSnapshot(off.simulations)===S.recordSnapshot(prior.simulations));
  module=await mod.readModuleReview(repo);await mod.mutateModuleSettings(repo,module,{id:'expenses',enabled:true});
  const final=await X.reviewSimulationReconciliation(cname,'reconcileSource',1,req),current=await X.exportSimulationLab(cname);
  ok(final.plan.cash.observedSelectedClosingMinor==='50000'&&S.recordSnapshot(current.simulations)===S.recordSnapshot(prior.simulations));
  await reject(()=>X.confirmSimulationReconciliation(cname,'reconcileSource',1,req,paid,true));
  const recoveredName=root+'reconciliation-recovered',recovered=await X.initializeSimulationLab(recoveredName,await C.decryptSimulationBackup(await C.encryptSimulationBackup(current,password),password));
  ok(A.archiveWireContent(recovered.archive)===A.archiveWireContent(current.archive)&&S.recordSnapshot(recovered.simulations)===S.recordSnapshot(current.simulations));
  const restored=await X.reviewSimulationReconciliation(recoveredName,'reconcileSource',1,req);ok(S.recordSnapshot(restored.plan)===S.recordSnapshot(final.plan));await reject(()=>X.confirmSimulationReconciliation(recoveredName,'reconcileSource',1,req,final,true));
  reconciliation={name:cname,request:req,review:final};
  console.log('SC_L10_RECONCILIATION_PASS');
 });
 return {checks,name,revision:(await X.exportSimulationLab(name)).simulations.revision,archives:(await X.exportSimulationLab(name)).archive.archives.length,reconciliation};
});assert.equal(report.checks.length,22);
const recon=report.reconciliation;
await page.context().setOffline(true);
try{
 const proof=await page.evaluate(async({name,request,review})=>{
  const X=await import('/src/data/archiveRepository.ts'),A=await import('/src/data/archiveBackup.ts'),S=await import('/src/data/reviewedRecord.ts');
  const before=await X.exportSimulationLab(name),confirmed=await X.confirmSimulationReconciliation(name,'reconcileSource',1,request,review,true),after=await X.exportSimulationLab(name);
  return {equal:S.recordSnapshot(confirmed)===S.recordSnapshot(review),unchanged:A.archiveWireContent(before.archive)===A.archiveWireContent(after.archive)&&S.recordSnapshot(before.simulations)===S.recordSnapshot(after.simulations),sync:confirmed.plan.sync};
 },recon);
 assert.deepEqual(proof,{equal:true,unchanged:true,sync:'NOT_IMPLEMENTED'});console.log('SC_L10_RECONCILIATION_OFFLINE_PASS',JSON.stringify({engine,...proof}));
}finally{await page.context().setOffline(false);}
delete report.reconciliation;
const out='sc-l10-ui/'+engine;await mkdir(out,{recursive:true});const captures=[];
// Actual PDF.js extraction and rendering on both engines, with downloadable synthetic evidence.
const pdfEvidence=await page.evaluate(async({name})=>{
 const X=await import('/src/data/archiveRepository.ts'),A=await import('/src/data/archiveBackup.ts'),S=await import('/src/data/reviewedRecord.ts'),R=await import('/src/domain/smartCalculator/registry.ts'),E=await import('/src/domain/smartCalculator/demoExamples.ts'),P=await import('/src/pdf/simulationReport.ts');
 const pdfjs=await import('/vendor/pdf-DMRcuM1e.js');pdfjs.GlobalWorkerOptions.workerSrc=location.origin+'/vendor/pdf.worker.min-CHFwMXne.mjs';
 const ok=(v,m)=>{if(!v)throw Error(m||'PDF evidence');};
 const before=await X.exportSimulationLab(name),artifacts=[];
 for(const kind of ['IMPORT_DISTRIBUTION','TENDER']){
  const id=kind==='TENDER'?'pdfTender':'pdfImport',draft={title:'Simulation PDF',kind,values:E.templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:'Note source fictive '+('A'.repeat(8000))};
  const r=R.mutateSimulationRegistry(R.emptySimulationRegistry(),0,{kind:'CREATE',id,draft}),v=R.mutateSimulationRegistry(r,1,{kind:'VALIDATE',id,expectedRevision:1,reviewedAt:'2026-12-08T09:00:00.000Z',acknowledged:true});
  const rendered=await P.renderSimulationReport(v,id,1),task=pdfjs.getDocument({data:rendered.bytes.slice(),isEvalSupported:false,enableXfa:false});
  const doc=await task.promise;
  try{
   ok(doc.numPages===rendered.pageCount&&doc.numPages>2,'PDF pagination');
   ok(rendered.layout.filter(x=>x.kind==='assumption').every(x=>x.page===2),'PDF assumptions grouped');
   ok(rendered.layout.find(x=>x.kind==='section'&&x.text.startsWith('2.')).page===2,'PDF section start');

   const texts=[],images=[];
   for(let i=1;i<=doc.numPages;i++){
    const p=await doc.getPage(i),viewport=p.getViewport({scale:1}),content=await p.getTextContent();
    const text=content.items.map(x=>x.str??'').join(' ');
    ok(text.includes('Page '+i+' / '+doc.numPages),'PDF footer');
    ok(text.includes('Rapport de simulation - non commercial'),'PDF header');
    for(const item of content.items){if(!item.str?.trim())continue;const [,,,,x,y]=item.transform;ok(x>=35&&x+item.width<=565&&y>15&&y<830,'PDF text bounds');}
    texts.push(text);const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await p.render({canvas,viewport}).promise;const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let dark=0;for(let j=0;j<pixels.length;j+=4)if(pixels[j]<100&&pixels[j+1]<100&&pixels[j+2]<100&&pixels[j+3]>0)dark++;
    ok(dark>100,'PDF blank render');images.push(canvas.toDataURL('image/png').split(',')[1]);canvas.width=0;canvas.height=0;p.cleanup();
   }
   const all=texts.join(' '),expected=kind==='TENDER'?'450,00 MAD':'560,00 MAD';
   ok(all.includes('Resultat economique : '+expected),'PDF independent reference');
   ok(all.includes('Central')&&all.includes('Favorable')&&all.includes('Defavorable')&&all.includes('HYPOTHESES SAISIES')&&all.includes('PROVENANCE ET LIMITES'),'PDF sections');
   ok(all.replace(/\\s/g,'').includes(rendered.sha256),'PDF source digest');
   ok(all.includes('Note source fictive')&&all.includes('Rapport non importable'),'PDF provenance');
   artifacts.push({kind,pages:doc.numPages,sha256:rendered.sha256,bytes:Array.from(rendered.bytes),images,texts});
  }finally{await task.destroy();}
 }
 const after=await X.exportSimulationLab(name);
 ok(S.recordSnapshot(after.simulations)===S.recordSnapshot(before.simulations)&&A.archiveWireContent(after.archive)===A.archiveWireContent(before.archive),'PDF wrote data');
 return artifacts;
},{name:report.name});
for(const evidence of pdfEvidence){
 const prefix=out+'/pdf-'+evidence.kind.toLowerCase();
 await writeFile(prefix+'.pdf',Buffer.from(evidence.bytes));
 for(let i=0;i<evidence.images.length;i++)await writeFile(prefix+'-p'+(i+1)+'.png',Buffer.from(evidence.images[i],'base64'));
 await writeFile(prefix+'.json',JSON.stringify({pages:evidence.pages,sha256:evidence.sha256,texts:evidence.texts},null,2));
}
console.log('SC_L10_PDF_PASS',JSON.stringify(pdfEvidence.map(e=>({kind:e.kind,pages:e.pages,sha256:e.sha256}))));

for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 await page.setViewportSize(viewport);await page.goto(origin+'/labs/smart-calculator-l10/editor.html?db='+encodeURIComponent(report.name));
 const click=name=>page.getByRole('button',{name,exact:true}).click(),status=page.locator('[data-sc-store-status]'),price=page.getByLabel('Prix central HT / kg',{exact:true});
 const wait=async(value)=>{try{await status.filter({hasText:value}).waitFor();}catch(e){console.log('SC_L10_UI_DIAGNOSTIC',JSON.stringify({viewport,status:await status.textContent().catch(()=>null),alerts:await page.getByRole('alert').allTextContents()}));throw e;}};
 const cap=async(name)=>{await page.evaluate(()=>document.fonts.ready);const d=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(d.documentWidth<=viewport.width);await page.screenshot({path:out+'/'+viewport.width+'-AFTER-'+name+'.png',fullPage:true,animations:'disabled'});captures.push({name,...d});};
 await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();
 // Deterministic digit-leading UUIDs for the two UI creates, without changing crypto for the engine.
 await page.evaluate((width)=>{let count=0;Object.defineProperty(crypto,'randomUUID',{configurable:true,value:()=>('90000000-0000-4000-8000-'+String(width*100+(++count)).padStart(12,'0'))});},viewport.width);
 await page.getByRole('button',{name:viewport.width===390?'Ouvrir l’exemple Import et distribution':'Import et distribution',exact:true}).click();
 await click('Créer un brouillon local');await wait('Brouillon sauvegardé');await price.fill('240');await page.waitForFunction(async(name)=>{const X=await import('/src/data/archiveRepository.ts');return (await X.exportSimulationLab(name)).simulations.simulations.some(s=>s.draft.price==='240'&&s.versions.length===0);},report.name);await wait('Brouillon sauvegardé');await cap('saved');
 const id='sc_90000000-0000-4000-8000-'+String(viewport.width*100+1).padStart(12,'0');
 const created=await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');return (await X.exportSimulationLab(name)).simulations.simulations.find(s=>s.id===id);},{name:report.name,id});assert.equal(created.draft.price,'240');assert.equal(created.versions.length,0);
 await page.reload();await page.evaluate((width)=>{Object.defineProperty(crypto,'randomUUID',{configurable:true,value:()=>('80000000-0000-4000-8000-'+String(width*100+2).padStart(12,'0'))});},viewport.width);await page.locator('[data-sc-resume-id="'+id+'"]').click();assert.equal(await price.inputValue(),'240');
 await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');await click('Enregistrer et valider');await wait('Simulation validée et sauvegardée');assert.ok(await page.getByText('Validation durable effectuée.',{exact:false}).isVisible());await cap('validated');
 await click('Modifier et recalculer');await price.fill('241');await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();await page.locator('[data-sc-resume-id="'+id+'"]').click();assert.equal(await price.inputValue(),'241');
 await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name)).simulations,s=r.simulations.find(s=>s.id===id);await X.mutateSimulationLab(name,r.revision,{kind:'AUTOSAVE',id,expectedRevision:s.revision,draft:{...s.draft,price:'999'}});},{name:report.name,id});
 await price.fill('242');await wait('Conflit : saisie locale conservée');assert.equal(await price.inputValue(),'242');await click('Fermer le brouillon');await wait('Conflit : saisie locale conservée');assert.equal(await price.inputValue(),'242');assert.ok(await page.getByRole('button',{name:'Conserver une copie locale',exact:true}).isVisible());await cap('conflict');
 const saved=await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name));return {row:r.simulations.simulations.find(s=>s.id===id),archives:r.archive.archives.length};},{name:report.name,id});assert.equal(saved.row.draft.price,'999');assert.equal(saved.row.versions.length,1);assert.equal(saved.archives,2);
 await click('Conserver une copie locale');await wait('Brouillon sauvegardé');assert.equal(await price.inputValue(),'242');const copied=await page.evaluate(async({name,id,width})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name)).simulations;return {original:r.simulations.find(s=>s.id===id),copy:r.simulations.find(s=>s.id==='sc_80000000-0000-4000-8000-'+String(width*100+2).padStart(12,'0'))};},{name:report.name,id,width:viewport.width});assert.equal(copied.original.draft.price,'999');assert.equal(copied.copy.draft.price,'242');assert.equal(copied.copy.versions.length,0);await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();
 const entries=await page.locator('.sc-resume').evaluateAll(xs=>xs.map(x=>({label:x.getAttribute('aria-label'),id:x.getAttribute('data-sc-resume-id')})));assert.equal(new Set(entries.map(x=>x.label)).size,entries.length);assert.equal(new Set(entries.map(x=>x.id)).size,entries.length);assert.ok(entries.some(x=>x.id===id));assert.ok(entries.some(x=>x.id===copied.copy.id));const listSize=await page.locator('.sc-store-list').evaluate(el=>({h:el.clientHeight,scroll:el.scrollHeight}));assert.ok(listSize.h<=260);await cap('library-identities');await page.locator('[data-sc-resume-id="'+copied.copy.id+'"]').click();assert.equal(await price.inputValue(),'242');
 await page.context().setOffline(true);
 try{
  const t=Date.now(),priorRevision=Number(await status.getAttribute('data-sc-saved-revision'));await price.fill('243');await page.waitForFunction(({prior})=>{const el=document.querySelector('[data-sc-store-status]');return el&&el.getAttribute('data-sc-dirty')==='false'&&Number(el.getAttribute('data-sc-saved-revision'))>prior&&el.textContent==='Brouillon sauvegardé';},{prior:priorRevision});const offline=await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=await X.exportSimulationLab(name);return {price:r.simulations.simulations.find(s=>s.id===id).draft.price,archives:r.archive.archives.length};},{name:report.name,id:copied.copy.id});assert.equal(offline.price,'243');assert.equal(offline.archives,2);console.log('SC_L10_OFFLINE_PASS',JSON.stringify({engine,width:viewport.width,elapsedMs:Date.now()-t}));
  await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();await page.locator('[data-sc-resume-id="'+copied.copy.id+'"]').click();assert.equal(await price.inputValue(),'243');await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();
 }finally{await page.context().setOffline(false);}

}
// Separate synthetic DB16 targets: real admission, durable CAS and replay at increasing history size.
await page.goto(origin+'/sc16.html');
const bench=await page.evaluate(async({name})=>{
 const X=await import('/src/data/archiveRepository.ts'),A=await import('/src/data/archiveBackup.ts'),SB=await import('/src/data/simulationBackup.ts'),R=await import('/src/domain/smartCalculator/registry.ts'),D=await import('/src/domain/smartCalculator/draftSession.ts'),E=await import('/src/domain/smartCalculator/demoExamples.ts'),C=await import('/src/data/encryptedBackup.ts');
 const ok=(v,m)=>{if(!v)throw Error(m||'benchmark assertion');},reject=async f=>{try{await f()}catch{return}throw Error('expected capacity rejection')};
 const source=await X.exportSimulationLab(name),archive=A.archiveWireContent(source.archive),rows=[];
 const password='synthetic-benchmark-only',at='2026-12-07T09:00:00.000Z';
 for(let i=0;i<100;i++){
  const kind=i%2===0?'IMPORT_DISTRIBUTION':'TENDER',id='bench'+String(i).padStart(3,'0'),draft={title:'Simulation synthétique '+i,kind,values:E.templateValues(kind),price:kind==='TENDER'?'100':'250',favorable:kind==='TENDER'?'110':'275',adverse:kind==='TENDER'?'90':'225',sourceText:''};
  const created=R.mutateSimulationRegistry(R.emptySimulationRegistry(),0,{kind:'CREATE',id,draft});
  const validated=R.mutateSimulationRegistry(created,1,{kind:'VALIDATE',id,expectedRevision:1,reviewedAt:at,acknowledged:true});
  rows.push(validated.simulations[0]);
 }
 const samples=[],timed=async f=>{const start=performance.now(),value=await f();return {value,ms:performance.now()-start};};
 const stats=xs=>({n:xs.length,medianMs:[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)],maxMs:Math.max(...xs),samplesMs:xs});
 for(const count of [1,10,50,100]){
  const db=name+'-bench-'+count;
  let admitted=rows.slice(0,count),allValidatedBytes=new TextEncoder().encode(JSON.stringify({schema:1,revision:count*2,simulations:admitted})).length,fullHistoryRejected=false;
  if(allValidatedBytes>R.SC_REGISTRY_LIMIT){
   await reject(()=>R.parseSimulationRegistry({schema:1,revision:count*2,simulations:admitted}));fullHistoryRejected=true;
   // Both caps apply independently. Keep all identities, substitute draft-only rows at the tail
   // until the real UTF-8 budget permits the fixture, with headroom for the measured edits.
   let n=count;do{n--;admitted=rows.slice(0,count).map((s,i)=>i<n?s:{...s,versions:[]});}while(new TextEncoder().encode(JSON.stringify({schema:1,revision:count+n,simulations:admitted})).length>R.SC_REGISTRY_LIMIT-1024&&n>0);
  }
  const validatedVersions=admitted.reduce((sum,s)=>sum+s.versions.length,0),registry=R.parseSimulationRegistry({schema:1,revision:count+validatedVersions,simulations:admitted}),wire={version:15,archive:source.archive,simulations:registry};
  const bytes=SB.assertSimulationBackupBudget(wire);ok(SB.assertSimulationBackupBudget(wire,bytes)===bytes);await reject(()=>SB.assertSimulationBackupBudget(wire,bytes-1));
  const init=await timed(()=>X.initializeSimulationLab(db,wire));
  ok(init.value.simulations.simulations.length===count);ok(A.archiveWireContent(init.value.archive)===archive);
  const read=[],write=[];
  let current=await X.exportSimulationLab(db);
  const session=D.createDraftSession(current.simulations,'bench000',(expected,cmd)=>X.mutateSimulationLab(db,expected,cmd));
  for(let j=0;j<5;j++){
   const got=await timed(()=>X.exportSimulationLab(db));read.push(got.ms);ok(got.value.simulations.simulations.length===count);
   const price=String(251+j);session.edit({...session.state().draft,price});
   const saved=await timed(()=>session.flush());write.push(saved.ms);ok(session.state().status==='SAVED'&&!session.state().dirty);
   current=await X.exportSimulationLab(db);ok(current.simulations.simulations[0].draft.price===price);ok(current.simulations.simulations[0].versions[0].wire===rows[0].versions[0].wire);ok(A.archiveWireContent(current.archive)===archive);
  }
  const row={count,validatedVersions,allValidatedBytes,fullHistoryRejected,archiveCount:current.archive.archives.length,wireBytes:SB.assertSimulationBackupBudget(current),initializeMs:init.ms,read:stats(read),sessionFlush:stats(write)};
  if(count===100){
   const prior=current.simulations.revision;
   await reject(()=>X.mutateSimulationLab(db,prior,{kind:'CREATE',id:'benchExtra',draft:rows[0].draft}));
   const proposed={kind:'AUTOSAVE',id:'bench000',expectedRevision:session.state().draftRevision,draft:{...session.state().draft,price:'299'}};
   const next=R.mutateSimulationRegistry(current.simulations,prior,proposed),nextBytes=SB.assertSimulationBackupBudget({...current,simulations:next});await reject(()=>X.mutateSimulationLab(db,prior,proposed,nextBytes-1));
   ok((await X.exportSimulationLab(db)).simulations.revision===prior,'capacity failure mutated data');
   const enc=await timed(()=>C.encryptSimulationBackup(current,password)),dec=await timed(()=>C.decryptSimulationBackup(enc.value,password)),rest=await timed(()=>X.initializeSimulationLab(db+'-recovery',dec.value));
   ok(JSON.stringify(rest.value.simulations)===JSON.stringify(current.simulations));ok(A.archiveWireContent(rest.value.archive)===archive);
   row.capacityRefusal=true;row.exactLimitRefusal=true;row.encryptedRestore={encryptMs:enc.ms,decryptMs:dec.ms,restoreMs:rest.ms,encryptedBytes:enc.value.length};
  }
  samples.push(row);console.log('SC_L10_BENCH '+JSON.stringify(row));
 }
 return {samples,scope:'synthetic DB16 with 2 real archived PDFs; 5 samples each; warm deterministic replay memo; count and byte caps independently enforced; no physical-device SLA'};
},{name:report.name});
await writeFile(out+'/benchmark.json',JSON.stringify({engine,...bench},null,2));
assert.equal(bench.samples.length,4);
const budgets={1:{read:50,write:100,initialize:250},10:{read:100,write:200,initialize:500},50:{read:300,write:800,initialize:1500},100:{read:600,write:1800,initialize:3000}};
for(const sample of bench.samples){
 const b=budgets[sample.count];assert.ok(b,'Unknown capacity sample');
 assert.ok(sample.read.maxMs<=b.read,'Read budget '+JSON.stringify(sample));
 assert.ok(sample.sessionFlush.maxMs<=b.write,'Write budget '+JSON.stringify(sample));
 assert.ok(sample.initializeMs<=b.initialize,'Initialize budget '+JSON.stringify(sample));
 if(sample.count===100){assert.ok(sample.encryptedRestore.encryptMs<=2000&&sample.encryptedRestore.decryptMs<=2000&&sample.encryptedRestore.restoreMs<=3000,'Recovery budget '+JSON.stringify(sample));}
}
console.log('SC_L10_L11B_PERF_PASS',JSON.stringify({engine,budgets,samples:bench.samples.map(s=>({count:s.count,readMax:s.read.maxMs,flushMax:s.sessionFlush.maxMs,initialize:s.initializeMs})),scope:'warm lab CI, not physical or cold PWA'}));
console.log('SC_L10_BENCH_PASS',JSON.stringify({engine,counts:bench.samples.map(x=>x.count),capacity:bench.samples[3].capacityRefusal}));
await writeFile(out+'/report.json',JSON.stringify({engine,captures},null,2));console.log('SC_L10_UI_PASS',JSON.stringify({engine,captures:captures.length}));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('SC_L10_PASS',JSON.stringify({engine,...report}));}finally{try{if(browser)await browser.close();}finally{await server.close();}}
