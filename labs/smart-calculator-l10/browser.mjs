import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {createServer} from 'vite';import {mkdir,writeFile} from 'node:fs/promises';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),origin='http://127.0.0.1:4179';assert(['chromium','webkit'].includes(engine));const server=await createServer({server:{host:'127.0.0.1',port:4179,strictPort:true}});let browser;
try{await server.listen();browser=await pw[engine].launch();const page=await browser.newPage(),errors=[],external=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.text().startsWith('SC_L10_'))console.log(m.text());});await page.route('**/*',r=>{if(!r.request().url().startsWith(origin+'/')){external.push(r.request().url());return r.abort();}if(r.request().url()===origin+'/sc16.html')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>SC DB16 lab</title>'});return r.continue();});await page.goto(origin+'/sc16.html');
const report=await page.evaluate(async()=>{
 const D=await import('/src/domain/documents.ts'),R=await import('/src/data/documentVersionRepository.ts'),B=await import('/src/data/backup.ts'),K=await import('/src/data/documentVersionBackup.ts'),L=await import('/src/data/release.ts'),X=await import('/src/data/archiveRepository.ts'),A=await import('/src/data/archiveBackup.ts'),S=await import('/src/data/reviewedRecord.ts'),C=await import('/src/data/encryptedBackup.ts'),E=await import('/src/domain/smartCalculator/demoExamples.ts'),Old=await import('/src/data/archiveLabRepository.ts'),New=await import('/src/data/simulationLabRepository.ts'),SB=await import('/src/data/simulationBackup.ts');
 const ok=(x,m)=>{if(!x)throw Error(m||'assertion')},reject=async f=>{try{await f()}catch{return}throw Error('expected rejection')},checks=[],check=async(name,f)=>{await f();checks.push(name);console.log('SC_L10_CHECK '+name)};
 const root='factea-docu-lab-u3c-sc16-'+crypto.randomUUID()+'-',name=root+'main',target=root+'restore',aborted=root+'aborted',seed=new R.DocumentVersionLabRepository(root+'seed'),now=new Date(),year=now.getFullYear(),password='synthetic-passphrase-16';
 const fixture=B.parseBackup({version:3,company:{...D.defaultCompany(year),name:'SC LAB',address:'Test',onboardingCompleted:true},documents:[],clients:[],catalog:[],counters:[],exportedAt:now.toISOString()});
 console.log('SC_L10_STAGE seed');await L.initializeDocumentVersionLab(fixture,seed);
 const issued=await seed.finalize({...D.newDocument('FACTURE',20),client:'CLIENT LAB',object:'SC',lines:[{id:crypto.randomUUID(),designation:'Test',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await seed.company());
 console.log('SC_L10_STAGE DB15 initialization');const core=await B.exportUnifiedBackup(seed);await X.initializeArchiveLab(K.documentVersionBackupWire(core.base,core.versions),name);console.log('SC_L10_STAGE DB15 initialized');const entry=A.archiveEntries(core).find(x=>x.entry.document.id===issued.id).entry;await X.archiveLabVersion(name,issued.id,1,S.recordSnapshot(entry),S.recordSnapshot(issued));
 console.log('SC_L10_STAGE migration');const before=await X.exportArchiveLab(name),original=A.archiveWireContent(before),review=await X.reviewSimulationMigration(name),bytes=await C.encryptArchiveBackup(before,password);
 await check('migration abort leaves DB15 intact',async()=>{await reject(()=>X.migrateSimulationLab(name,review,bytes,password,true));ok(A.archiveWireContent(await X.exportArchiveLab(name))===original);});
 await check('wrong password and stale review refuse',async()=>{await reject(()=>X.migrateSimulationLab(name,review,bytes,'wrong'));await reject(()=>X.migrateSimulationLab(name,{...review,token:'wrong'},bytes,password));});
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
  await reject(()=>X.restoreSimulationLab(name,incoming,review.expected,true));ok(S.recordSnapshot((await X.exportSimulationLab(name)).simulations)===S.recordSnapshot(baseline.simulations));
  const restored=await X.restoreSimulationLab(name,incoming,review.expected);ok(restored.simulations.simulations.length===2);ok(A.archiveWireContent(restored.archive)===original);
  await reject(()=>X.restoreSimulationLab(name,incoming,review.expected));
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
 return {checks,name,revision:(await X.exportSimulationLab(name)).simulations.revision,archives:(await X.exportSimulationLab(name)).archive.archives.length};
});assert.equal(report.checks.length,12);
const out='sc-l10-ui/'+engine;await mkdir(out,{recursive:true});const captures=[];
for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 await page.setViewportSize(viewport);await page.goto(origin+'/labs/smart-calculator-l10/editor.html?db='+encodeURIComponent(report.name));
 const click=name=>page.getByRole('button',{name,exact:true}).click(),status=page.locator('[data-sc-store-status]'),price=page.getByLabel('Prix central HT / kg',{exact:true});
 const wait=async(value)=>{await status.filter({hasText:value}).waitFor();};
 const cap=async(name)=>{await page.evaluate(()=>document.fonts.ready);const d=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(d.documentWidth<=viewport.width);await page.screenshot({path:out+'/'+viewport.width+'-AFTER-'+name+'.png',fullPage:true,animations:'disabled'});captures.push({name,...d});};
 await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();
 await page.getByRole('button',{name:viewport.width===390?'Ouvrir l’exemple Import et distribution':'Import et distribution',exact:true}).click();
 await click('Créer un brouillon local');await wait('Brouillon sauvegardé');await price.fill('240');await page.waitForFunction(async(name)=>{const X=await import('/src/data/archiveRepository.ts');return (await X.exportSimulationLab(name)).simulations.simulations.some(s=>s.draft.price==='240'&&s.versions.length===0);},report.name);await wait('Brouillon sauvegardé');await cap('saved');
 const id=await page.evaluate(async(name)=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name)).simulations;return r.simulations.find(s=>s.draft.price==='240'&&s.versions.length===0).id;},report.name);
 await page.reload();await click('Reprendre Import et distribution · '+id.slice(0,8));assert.equal(await price.inputValue(),'240');
 await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');await click('Enregistrer et valider');await wait('Simulation validée et sauvegardée');await cap('validated');
 await click('Modifier et recalculer');await price.fill('241');await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();await click('Reprendre Import et distribution · '+id.slice(0,8));assert.equal(await price.inputValue(),'241');
 await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name)).simulations,s=r.simulations.find(s=>s.id===id);await X.mutateSimulationLab(name,r.revision,{kind:'AUTOSAVE',id,expectedRevision:s.revision,draft:{...s.draft,price:'999'}});},{name:report.name,id});
 await price.fill('242');await wait('Conflit : saisie locale conservée');assert.equal(await price.inputValue(),'242');await click('Fermer le brouillon');await wait('Conflit : saisie locale conservée');assert.equal(await price.inputValue(),'242');await cap('conflict');
 const saved=await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name));return {row:r.simulations.simulations.find(s=>s.id===id),archives:r.archive.archives.length};},{name:report.name,id});assert.equal(saved.row.draft.price,'999');assert.equal(saved.row.versions.length,1);assert.equal(saved.archives,2);
 await click('Conserver une copie locale');await wait('Brouillon sauvegardé');assert.equal(await price.inputValue(),'242');const copied=await page.evaluate(async({name,id})=>{const X=await import('/src/data/archiveRepository.ts');const r=(await X.exportSimulationLab(name)).simulations;return {original:r.simulations.find(s=>s.id===id),copy:r.simulations.find(s=>s.draft.title.endsWith('copie de conflit')&&s.draft.price==='242')};},{name:report.name,id});assert.equal(copied.original.draft.price,'999');assert.equal(copied.copy.versions.length,0);await click('Fermer le brouillon');await page.getByRole('heading',{name:'Choisir un modèle'}).waitFor();
}
await writeFile(out+'/report.json',JSON.stringify({engine,captures},null,2));console.log('SC_L10_UI_PASS',JSON.stringify({engine,captures:captures.length}));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('SC_L10_PASS',JSON.stringify({engine,...report}));}finally{try{if(browser)await browser.close();}finally{await server.close();}}
