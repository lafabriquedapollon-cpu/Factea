import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;
const origin='http://127.0.0.1:18775',entry=process.cwd()+'/app-archive-lab-entry.tsx';let browser;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18775','--strictPort'],{stdio:'inherit'});
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 fs.writeFileSync(entry,`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {App} from '/src/App.tsx';
 import {UnifiedVersionPdf} from '/src/components/UnifiedVersionPdf.tsx';
 import {ReleaseGate} from '/src/components/ReleaseGate.tsx';
 import {RescueScreen} from '/src/components/RescueScreen.tsx';
 import {exportUnifiedBackup} from '/src/data/backup.ts';
 import {parseDocumentVersionBackup} from '/src/data/documentVersionBackup.ts';
 import {decryptDocumentVersionBackup} from '/src/data/encryptedBackup.ts';
 import {documentVersionLabReady} from '/src/data/release.ts';
 import {DocumentVersionLabRepository} from '/src/data/documentVersionRepository.ts';
 import {ArchiveLabRepository} from '/src/data/archiveLabRepository.ts';
 import {initializeArchiveLab,exportArchiveLab,archiveLabVersion,archiveLabReady} from '/src/data/archiveRepository.ts';
 import {archiveEntries,parseArchiveBackup,archiveWireContent} from '/src/data/archiveBackup.ts';
 import {documentVersionBackupWire} from '/src/data/documentVersionBackup.ts';
 import {newDocument,defaultCompany} from '/src/domain/documents.ts';
 import {recordSnapshot} from '/src/data/reviewedRecord.ts';
 import '/src/style.css';
 const seed=new DocumentVersionLabRepository('factea-docu-lab-u3c-viewer-seed');
 let repo=seed;
 await repo.put('settings',{...defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true},'company');
 const original={};window.labDocs={};
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){
  const d=await repo.finalize({...newDocument(type==='CANCELLED'?'BC':type,20),client:'CLIENT LAB '+type,object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await repo.company());
  const current=d;
  window.labDocs[type]={id:current.id,number:current.number};original[current.id]=recordSnapshot(current);
 }
 const before=await exportUnifiedBackup(seed),name='factea-docu-lab-u3c-viewer-db';
 await initializeArchiveLab(documentVersionBackupWire(before.base,before.versions),name);repo=new ArchiveLabRepository(name);
 const cancelledId=window.labDocs.CANCELLED.id,cancelSource=before.base.documents.find(d=>d.id===cancelledId),cancelEntry=archiveEntries(before).find(x=>x.entry.document.id===cancelledId).entry;
 await archiveLabVersion(name,cancelledId,1,recordSnapshot(cancelEntry),recordSnapshot(cancelSource));
 const cancelled=await repo.cancel(cancelledId,cancelSource);original[cancelledId]=recordSnapshot(cancelled);
 window.archiveState=()=>exportArchiveLab(name);
 window.archiveContent=async()=>archiveWireContent(await exportArchiveLab(name));
 window.wireContent=w=>archiveWireContent(w);
 window.decryptV14=async(bytes,pass)=>{const {decryptArchiveBackup}=await import('/src/data/encryptedBackup.ts');const {archiveBackupWire}=await import('/src/data/archiveBackup.ts');const x=await decryptArchiveBackup(new Uint8Array(bytes),pass);return archiveWireContent(await archiveBackupWire(x.base,x.archives))};
 window.archiveBytes=async(type,v)=>Array.from((await parseArchiveBackup(await exportArchiveLab(name))).archives.find(r=>r.id===JSON.stringify([window.labDocs[type].id,v])).bytes);
 window.inspectApp=async type=>{const w=await repo.readVersions(),id=window.labDocs[type].id;return {same:recordSnapshot(w.documents.find(d=>d.id===id))===original[id],entries:w.versions.native.find(c=>c.documentId===id).entries}};
 const root=createRoot(document.getElementById('root'));
 let recoveryTarget;
 window.recoverArchive=suffix=>{recoveryTarget='factea-docu-lab-u3c-viewer-recovery-'+suffix;const target=new ArchiveLabRepository(recoveryTarget);root.render(React.createElement(ReleaseGate,{key:recoveryTarget,labRepository:target},React.createElement(App,{labRepository:target})))};
 window.recoveryExists=async()=> (await indexedDB.databases()).some(d=>d.name===recoveryTarget);
 window.recoveryContent=async()=>{if(!await archiveLabReady(recoveryTarget))throw Error('not ready');return archiveWireContent(await exportArchiveLab(recoveryTarget))};
 window.openArchiveRescue=()=>root.render(React.createElement(RescueScreen,{key:recoveryTarget,archiveName:recoveryTarget}));
 window.openAbsentRescue=()=>root.render(React.createElement(RescueScreen,{key:'absent',archiveName:'factea-docu-lab-u3c-viewer-absent-rescue'}));
 window.noAbsentRescue=async()=> !(await indexedDB.databases()).some(d=>d.name==='factea-docu-lab-u3c-viewer-absent-rescue');
 window.staleViewer=async(type)=>{const w=await repo.readVersions(),id=window.labDocs[type].id,current=w.documents.find(d=>d.id===id),entry=w.versions.native.find(c=>c.documentId===id).entries.at(-1);root.render(React.createElement(UnifiedVersionPdf,{key:crypto.randomUUID(),entry,current,company:await repo.company(),archiveName:name,onClose:()=>{}}))};
 window.cancelLive=async(type)=>{const other=new ArchiveLabRepository(name),current=await other.get('documents',window.labDocs[type].id);return other.cancel(current.id,current)};
 window.remount=()=>{repo=new ArchiveLabRepository(name);root.render(React.createElement(App,{key:crypto.randomUUID(),labRepository:repo}))};
 window.corruptArchive=async(type,v)=>{const db=await repo.open();try{await new Promise((resolve,reject)=>{const tx=db.transaction(['pdfArchives'],'readwrite'),s=tx.objectStore('pdfArchives'),key=JSON.stringify([window.labDocs[type].id,v]),r=s.get(key);r.onsuccess=()=>{const row=r.result;row.bytes[row.bytes.length-1]^=1;s.put(row,key)};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})}finally{db.close()}};
 root.render(React.createElement(App,{labRepository:repo}));
 `);
 browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage({viewport:{width:390,height:844}}),errors=[],geometry=[];
 p.on('pageerror',e=>{errors.push(String(e));console.error('APP_LAB_ERROR',String(e))});
 p.on('console',m=>{if(m.type()==='error')console.error('APP_LAB_CONSOLE',m.text())});
 await p.route(origin+'/app-archive-lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/app-archive-lab-entry.tsx"></script></body></html>'}));
 await p.goto(origin+'/app-archive-lab.html');await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
 fs.mkdirSync(out,{recursive:true});const btn=name=>p.getByRole('button',{name,exact:true});
 const shots=async name=>{for(const width of [390,430,768]){await p.setViewportSize({width,height:844});await p.evaluate(()=>scrollTo(0,0));const g=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(g.scroll<=g.width+1,JSON.stringify(g));geometry.push({name,...g});await p.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true})}await p.setViewportSize({width:390,height:844})};
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){
  await btn('Documents').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Tous').click();
  const d=await p.evaluate(type=>window.labDocs[type],type);
  await p.getByLabel('Rechercher un document').fill(d.number);
  const label={FACTURE:'Facture',DEVIS:'Devis',BL:'Bon de livraison',BC:'Bon de commande',PROFORMA:'Facture proforma',CANCELLED:'Bon de commande'}[type]+' · CLIENT LAB '+type;
  const row=p.locator('.history-row').filter({has:p.getByText(label,{exact:true})});
  await row.waitFor({state:'visible'});
  assert.equal(await row.count(),1,'unique row '+type);
  assert((await row.locator('small').first().innerText()).startsWith(d.number+' · '),'exact number '+type);
  await row.click();
  await p.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();
  for(const old of ['Corriger la facture','Modifier la présentation','Historique des versions'])assert.equal(await btn(old).count(),0);
  assert(await btn('PDF / Partager').isEnabled());
  await shots('AFTER-'+type+'-actions');
  await btn('PDF / Partager').click();await p.getByRole('heading',{name:'PDF · V1',exact:true}).waitFor();await p.locator('canvas[data-ready=true]').waitFor();await p.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();await shots('AFTER-'+type+'-PDF-V1');assert.equal(await btn('Partager PDF + texte').isDisabled(),type==='CANCELLED');if(type==='CANCELLED'){assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);assert.equal(await p.getByRole('link',{name:'Ouvrir le PDF'}).count(),0)}await btn('Retour aux versions').click();await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();
  if(type==='CANCELLED'){assert.equal(await btn('Modifier').count(),0);await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();assert(await btn('Modifier depuis V1').isDisabled());}
  else{
   await btn('Modifier').click();await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor();await p.getByLabel('Masquer la date sur le PDF').check();await p.getByLabel('Motif',{exact:true}).fill('Saisie lab');await btn('Enregistrer V2').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();const state=await p.evaluate(type=>window.inspectApp(type),type);assert(state.same);assert.equal(state.entries.length,2);assert(state.entries[1].presentation.options.hideDate);await shots('AFTER-'+type+'-versions');await btn('PDF V2').click();await p.locator('canvas[data-ready=true]').waitFor();await p.getByRole('heading',{name:'PDF · V2',exact:true}).waitFor();const expected=await p.getByRole('link',{name:'Télécharger PDF'}).getAttribute('href');assert.equal(expected,'#');const bytes=await p.evaluate(type=>window.archiveBytes(type,2),type);assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');assert.deepEqual(bytes,await p.evaluate(type=>window.archiveBytes(type,2),type));await p.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();assert.equal(await p.getByRole('link',{name:'Ouvrir le PDF'}).getAttribute('href'),expected);await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{window.sharedPdf=d.files[0]}})});await btn('Partager PDF + texte').click();await p.getByText('Partage demandé au système.',{exact:true}).waitFor();assert.deepEqual(await p.evaluate(async()=>Array.from(new Uint8Array(await window.sharedPdf.arrayBuffer()))),bytes);const dl=p.waitForEvent('download');await p.getByRole('link',{name:'Télécharger PDF'}).click();await(await dl).saveAs(out+'/viewer-'+type+'-v2.pdf');assert.deepEqual(fs.readFileSync(out+'/viewer-'+type+'-v2.pdf'),Buffer.from(bytes));await shots('AFTER-'+type+'-PDF-V2');await btn('Retour aux versions').click();
   await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();await p.getByText('V2 · Présentation',{exact:true}).waitFor();
  }
  await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Retour').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Accueil').click();await p.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();
 }

 const wire=await p.evaluate(()=>window.archiveState());assert.equal(wire.archives.length,11);
 await p.evaluate(()=>window.remount());await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
 const openFactura=async()=>{await btn('Documents').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Tous').click();await p.getByLabel('Rechercher un document').fill((await p.evaluate(()=>window.labDocs.FACTURE)).number);await p.locator('.history-row').filter({has:p.getByText('Facture · CLIENT LAB FACTURE',{exact:true})}).click();await btn('PDF / Partager').click()};
 await openFactura();await p.getByRole('heading',{name:'PDF · V2',exact:true}).waitFor();await p.locator('canvas[data-ready=true]').waitFor();const reopened=p.waitForEvent('download');await p.getByRole('link',{name:'Télécharger PDF'}).click();await(await reopened).saveAs(out+'/reopened.pdf');assert.deepEqual(fs.readFileSync(out+'/reopened.pdf'),Buffer.from(await p.evaluate(()=>window.archiveBytes('FACTURE',2))));assert.equal(await p.evaluate(()=>window.archiveContent()),await p.evaluate(w=>window.wireContent(w),wire));await shots('AFTER-reopened-archive');
 await btn('Retour aux versions').click();await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Retour').click();await btn('Accueil').click();
 await btn('Réglages').click();await p.getByText('Sauvegardes et restauration',{exact:true}).click();await p.getByRole('heading',{name:'Sauvegarde locale',exact:true}).waitFor();await shots('AFTER-V14-settings');
 const j=p.waitForEvent('download');await btn('Exporter la sauvegarde').click();await(await j).saveAs(out+'/v14-synthetic.json');const exported=JSON.parse(fs.readFileSync(out+'/v14-synthetic.json','utf8'));assert.equal(exported.version,14);assert.equal(exported.archives.length,11);assert.equal(await p.evaluate(w=>window.wireContent(w),exported),await p.evaluate(()=>window.archiveContent()));const stamped=await p.evaluate(w=>{const base=w.base.base.version===12?w.base.base.base:w.base.base;return Math.abs(Date.now()-Date.parse(base.exportedAt))},exported);assert(stamped<120000);
 const bad=structuredClone(exported);bad.archives[0].sha='0'.repeat(64);await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await p.getByText(/Empreinte PDF invalide/).first().waitFor();assert.equal(await btn('Restaurer la sauvegarde').count(),0);
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles(out+'/v14-synthetic.json');await p.getByText('Archives PDF : 11 conservée(s), 0 ajoutée(s).',{exact:true}).waitFor();assert(await btn('Restaurer la sauvegarde').isEnabled());await shots('AFTER-V14-reviewed');await btn('Annuler la sélection').click();
 await btn('Exporter une copie chiffrée').click();await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill('synthetic archive backup');await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill('synthetic archive backup');const encrypted=p.waitForEvent('download');await btn('Créer la sauvegarde chiffrée').click();await(await encrypted).saveAs(out+'/v14-synthetic.factea');await p.getByText('Copie chiffrée créée et déchiffrement vérifié.',{exact:false}).waitFor();assert.equal(await p.evaluate(({bytes,pass})=>window.decryptV14(bytes,pass),{bytes:Array.from(fs.readFileSync(out+'/v14-synthetic.factea')),pass:'synthetic archive backup'}),await p.evaluate(()=>window.archiveContent()));
 await p.getByLabel('Choisir une sauvegarde chiffrée').setInputFiles(out+'/v14-synthetic.factea');await p.getByLabel('Phrase secrète de la copie',{exact:true}).fill('synthetic archive backup');await btn('Déchiffrer et vérifier').click();await p.getByText('Archives PDF : 11 conservée(s), 0 ajoutée(s).',{exact:true}).waitFor();p.once('dialog',d=>d.accept());await btn('Restaurer la sauvegarde').click();await p.getByText('Sauvegarde restaurée',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>window.archiveContent()),await p.evaluate(w=>window.wireContent(w),exported));console.log('U3C_BACKUP_UI_PASS',engine,11);

 const expectedContent=await p.evaluate(w=>window.wireContent(w),exported);
 await p.evaluate(()=>window.recoverArchive('json'));await p.getByRole('heading',{name:'Récupérer votre historique'}).waitFor();assert.equal(await p.evaluate(()=>window.recoveryExists()),false);
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await p.getByText(/Empreinte PDF invalide/).first().waitFor();assert.equal(await btn('Récupérer et ouvrir FACTEA').count(),0);assert.equal(await p.evaluate(()=>window.recoveryExists()),false);
 const missing=structuredClone(exported),core=missing.base.base.version===12?missing.base.base.base:missing.base.base;delete core.counters;
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'missing.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(missing))});await p.getByText(/compteurs explicites/).first().waitFor();assert.equal(await p.evaluate(()=>window.recoveryExists()),false);
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles(out+'/v14-synthetic.json');await p.getByText('PDF archivés vérifiés : 11',{exact:true}).waitFor();assert(await btn('Récupérer et ouvrir FACTEA').isDisabled());assert.equal(await p.evaluate(()=>window.recoveryExists()),false);await shots('AFTER-V14-recovery');await p.getByRole('checkbox').check();await btn('Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();assert.equal(await p.evaluate(()=>window.recoveryContent()),expectedContent);
 await p.evaluate(()=>window.recoverArchive('encrypted'));await p.getByLabel('Choisir une sauvegarde chiffrée').setInputFiles(out+'/v14-synthetic.factea');await p.getByLabel('Phrase secrète de la copie').fill('synthetic archive backup');await btn('Déchiffrer et vérifier').click();await p.getByText('PDF archivés vérifiés : 11',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>window.recoveryExists()),false);await p.getByRole('checkbox').check();await btn('Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();assert.equal(await p.evaluate(()=>window.recoveryContent()),expectedContent);
 await p.evaluate(()=>window.openArchiveRescue());await p.getByRole('heading',{name:'Export de secours FACTEA'}).waitFor();assert(await btn('Lire la base locale').isDisabled());await p.getByRole('checkbox').check();await btn('Lire la base locale').click();await p.getByText('PDF archivés vérifiés : 11',{exact:true}).waitFor();await shots('AFTER-V14-rescue');
 const rescueJson=p.waitForEvent('download');p.once('dialog',d=>d.accept());await btn('Exporter le JSON de secours').click();await(await rescueJson).saveAs(out+'/v14-rescue.json');assert.equal(await p.evaluate(w=>window.wireContent(w),JSON.parse(fs.readFileSync(out+'/v14-rescue.json','utf8'))),expectedContent);
 await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill('synthetic rescue archive');await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill('synthetic rescue archive');const rescueEnc=p.waitForEvent('download');await btn('Exporter la copie chiffrée de secours').click();await(await rescueEnc).saveAs(out+'/v14-rescue.factea');assert.equal(await p.evaluate(({bytes,pass})=>window.decryptV14(bytes,pass),{bytes:Array.from(fs.readFileSync(out+'/v14-rescue.factea')),pass:'synthetic rescue archive'}),expectedContent);assert.equal(await p.evaluate(()=>window.recoveryContent()),expectedContent);
 await p.evaluate(()=>window.openAbsentRescue());await p.getByRole('checkbox').check();await btn('Lire la base locale').click();await p.getByRole('alert').filter({hasText:'Aucune base archive présente'}).waitFor();assert.equal(await p.evaluate(()=>window.noAbsentRescue()),true);assert.equal(await btn('Exporter le JSON de secours').count(),0);assert.equal(await btn('Exporter la copie chiffrée de secours').count(),0);assert.equal(await p.getByLabel('Nouvelle phrase secrète',{exact:true}).count(),0);
 console.log('U3C_RECOVERY_UI_PASS',engine,11);

 await p.evaluate(()=>window.remount());await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
 await p.evaluate(()=>window.staleViewer('BC'));await p.locator('canvas[data-ready=true]').waitFor();
 await p.evaluate(()=>{window.staleShares=0;Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{window.staleShares++}})});
 await p.evaluate(()=>window.cancelLive('BC'));await btn('Partager PDF + texte').click();await p.getByText(/Document modifié ou annulé/).waitFor();assert.equal(await p.evaluate(()=>window.staleShares),0);assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);await shots('AFTER-stale-diffusion-refused');
 console.log('U4B_DIFFUSION_PASS',engine);
 await p.evaluate(()=>window.remount());await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
 await openFactura();await p.getByRole('heading',{name:'PDF · V2',exact:true}).waitFor();await p.locator('canvas[data-ready=true]').waitFor();await btn('Retour aux versions').click();await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await p.evaluate(()=>window.corruptArchive('FACTURE',2));await btn('PDF / Partager').click();
 await p.getByText(/Empreinte PDF invalide/).first().waitFor();assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/archive-app.json',JSON.stringify({types:6,archives:11,geometry,scope:'DB15 viewer, settings, fresh recovery and read-only rescue UI'},null,2));console.log('U3C_VIEWER_PASS',engine,6,11,geometry.length);
}finally{fs.rmSync(entry,{force:true});await browser?.close();server.kill()}
