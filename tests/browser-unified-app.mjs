import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;
const origin='http://127.0.0.1:18775',entry=process.cwd()+'/app-version-lab-entry.tsx';let browser;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18775','--strictPort'],{stdio:'inherit'});
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 fs.writeFileSync(entry,`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {App} from '/src/App.tsx';
 import {ReleaseGate} from '/src/components/ReleaseGate.tsx';
 import {RescueScreen} from '/src/components/RescueScreen.tsx';
 import {exportUnifiedBackup} from '/src/data/backup.ts';
 import {parseDocumentVersionBackup} from '/src/data/documentVersionBackup.ts';
 import {decryptDocumentVersionBackup} from '/src/data/encryptedBackup.ts';
 import {documentVersionLabReady} from '/src/data/release.ts';
 import {DocumentVersionLabRepository} from '/src/data/documentVersionRepository.ts';
 import {newDocument,defaultCompany} from '/src/domain/documents.ts';
 import {recordSnapshot} from '/src/data/reviewedRecord.ts';
 import '/src/style.css';
 const repo=new DocumentVersionLabRepository('factea-docu-lab-app');
 await repo.put('settings',{...defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true},'company');
 const original={};window.labDocs={};
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){
  const d=await repo.finalize({...newDocument(type==='CANCELLED'?'BC':type,20),client:'CLIENT LAB '+type,object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await repo.company());
  const current=type==='CANCELLED'?await repo.cancel(d.id,d):d;
  window.labDocs[type]={id:current.id,number:current.number};original[current.id]=recordSnapshot(current);
 }
 window.inspectApp=async type=>{const w=await repo.readVersions(),id=window.labDocs[type].id;return {same:recordSnapshot(w.documents.find(d=>d.id===id))===original[id],entries:w.versions.native.find(c=>c.documentId===id).entries}};
 const root=createRoot(document.getElementById('root'));
 const stable=({base,versions})=>{const {exportedAt,...rest}=base;return recordSnapshot({base:rest,versions})};
 let target;
 window.openRecoveryLab=suffix=>{target=new DocumentVersionLabRepository('factea-docu-lab-recovery-'+suffix);root.render(React.createElement(ReleaseGate,{key:target.name,labRepository:target},React.createElement(App,{labRepository:target})))};
 window.recoveredMatches=async wire=>stable(await exportUnifiedBackup(target))===stable(parseDocumentVersionBackup(wire));
 window.recoveryReady=()=>documentVersionLabReady(target);
 window.openRescueLab=()=>root.render(React.createElement(RescueScreen,{labName:target.name}));
 window.checkRescueEncrypted=async({bytes,wire})=>stable(await decryptDocumentVersionBackup(new Uint8Array(bytes),'synthetic rescue phrase'))===stable(parseDocumentVersionBackup(wire));
 root.render(React.createElement(App,{labRepository:repo}));
 `);
 browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage({viewport:{width:390,height:844}}),errors=[],geometry=[];
 p.on('pageerror',e=>{errors.push(String(e));console.error('APP_LAB_ERROR',String(e))});
 p.on('console',m=>{if(m.type()==='error')console.error('APP_LAB_CONSOLE',m.text())});
 await p.route(origin+'/app-version-lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/app-version-lab-entry.tsx"></script></body></html>'}));
 await p.goto(origin+'/app-version-lab.html');await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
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
  await btn('PDF / Partager').click();await p.getByRole('heading',{name:'PDF · V1',exact:true}).waitFor();await p.locator('canvas[data-ready=true]').waitFor();await shots('AFTER-'+type+'-PDF-V1');assert.equal(await btn('Partager PDF + texte').isDisabled(),type==='CANCELLED');await btn('Retour aux versions').click();await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();
  if(type==='CANCELLED'){assert.equal(await btn('Modifier').count(),0);await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();assert(await btn('Modifier depuis V1').isDisabled());}
  else{
   await btn('Modifier').click();await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor();await p.getByLabel('Masquer la date sur le PDF').check();await p.getByLabel('Motif',{exact:true}).fill('Saisie lab');await btn('Enregistrer V2').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();const state=await p.evaluate(type=>window.inspectApp(type),type);assert(state.same);assert.equal(state.entries.length,2);assert(state.entries[1].presentation.options.hideDate);await shots('AFTER-'+type+'-versions');await btn('PDF V2').click();await p.locator('canvas[data-ready=true]').waitFor();await p.getByRole('heading',{name:'PDF · V2',exact:true}).waitFor();const expected=await p.getByRole('link',{name:'Télécharger PDF'}).getAttribute('href');const bytes=await p.evaluate(async url=>Array.from(new Uint8Array(await(await fetch(url)).arrayBuffer())),expected);assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');assert.equal(await p.getByRole('link',{name:'Ouvrir le PDF'}).getAttribute('href'),expected);await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{window.sharedPdf=d.files[0]}})});await btn('Partager PDF + texte').click();await p.getByText('Partage demandé au système.',{exact:true}).waitFor();assert.deepEqual(await p.evaluate(async()=>Array.from(new Uint8Array(await window.sharedPdf.arrayBuffer()))),bytes);const dl=p.waitForEvent('download');await p.getByRole('link',{name:'Télécharger PDF'}).click();await(await dl).saveAs(out+'/viewer-'+type+'-v2.pdf');assert.deepEqual(fs.readFileSync(out+'/viewer-'+type+'-v2.pdf'),Buffer.from(bytes));await shots('AFTER-'+type+'-PDF-V2');await btn('Retour aux versions').click();
   await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();await p.getByText('V2 · Présentation',{exact:true}).waitFor();
  }
  await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Retour').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Accueil').click();await p.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();
 }
 // U2b2a: backup through actual Settings, no synthetic state injection.
 await btn('Réglages').click();await p.getByText('Sauvegardes et restauration',{exact:true}).click();await p.getByRole('heading',{name:'Sauvegarde locale',exact:true}).waitFor();
 await shots('AFTER-V13-settings');
 const downloadJson=p.waitForEvent('download');await btn('Exporter la sauvegarde').click();const json=await downloadJson;await json.saveAs(out+'/v13-synthetic.json');const wire=JSON.parse(fs.readFileSync(out+'/v13-synthetic.json','utf8'));assert.equal(wire.version,13);assert.equal(wire.versions.native.length,6);assert.equal(wire.versions.native.reduce((n,c)=>n+c.entries.length,0),11);
 const divergent=structuredClone(wire);divergent.versions.native.find(c=>c.entries.length===2).entries[1].reason='Divergence';
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'divergent.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(divergent))});await p.getByText('Copie à vérifier',{exact:true}).waitFor();assert(await btn('Restaurer la sauvegarde').isDisabled());await shots('AFTER-V13-refused');
 await btn('Annuler la sélection').click();await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'v13.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(wire))});await p.getByText('Versions documentaires conservées après restauration : 11 (dont 0 ajoutée(s)). Aucun document original remplacé par une proposition.',{exact:true}).waitFor();assert(await btn('Restaurer la sauvegarde').isEnabled());await shots('AFTER-V13-reviewed');await btn('Annuler la sélection').click();
 await btn('Exporter une copie chiffrée').click();await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill('synthetic backup phrase');await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill('synthetic backup phrase');const encEvent=p.waitForEvent('download');await btn('Créer la sauvegarde chiffrée').click();const enc=await encEvent;await enc.saveAs(out+'/v13-synthetic.factea');await p.getByText('Copie chiffrée créée et déchiffrement vérifié.',{exact:false}).waitFor();
 await p.getByLabel('Choisir une sauvegarde chiffrée').setInputFiles(out+'/v13-synthetic.factea');await p.getByLabel('Phrase secrète de la copie',{exact:true}).fill('synthetic backup phrase');await btn('Déchiffrer et vérifier').click();await p.getByText('Versions documentaires conservées après restauration : 11 (dont 0 ajoutée(s)). Aucun document original remplacé par une proposition.',{exact:true}).waitFor();p.once('dialog',d=>d.accept());await btn('Restaurer la sauvegarde').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();await p.getByText('Sauvegarde restaurée',{exact:true}).waitFor();
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){const result=await p.evaluate(type=>window.inspectApp(type),type);assert(result.same);assert.equal(result.entries.length,type==='CANCELLED'?1:2)}
 console.log('UNIFIED_BACKUP_UI_PASS',engine,11);
 // U2b2b: fresh V13 admission through actual release gate and read-only rescue.
 await p.evaluate(()=>window.openRecoveryLab('json'));await p.getByLabel('Choisir une sauvegarde JSON').waitFor({state:'attached'});await shots('AFTER-V13-gate');
 const missing=structuredClone(wire);const leaf=missing.base.version===12&&missing.base.base?missing.base.base:missing.base;delete leaf.counters;
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'missing-counters.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(missing))});await p.getByRole('alert').filter({hasText:'compteurs explicites'}).waitFor();assert.equal(await p.evaluate(()=>window.recoveryReady()),false);
 await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles(out+'/v13-synthetic.json');await p.getByText('Versions documentaires : 11.',{exact:false}).waitFor();assert(await btn('Récupérer et ouvrir FACTEA').isDisabled());await shots('AFTER-V13-gate-review');await p.getByRole('checkbox').check();await btn('Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();assert(await p.evaluate(w=>window.recoveredMatches(w),wire));
 await p.evaluate(()=>window.openRecoveryLab('encrypted'));await p.getByLabel('Choisir une sauvegarde chiffrée').setInputFiles(out+'/v13-synthetic.factea');await p.getByLabel('Phrase secrète de la copie').fill('synthetic backup phrase');await btn('Déchiffrer et vérifier').click();await p.getByText('Versions documentaires : 11.',{exact:false}).waitFor();await p.getByRole('checkbox').check();await btn('Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();assert(await p.evaluate(w=>window.recoveredMatches(w),wire));
 await p.evaluate(()=>window.openRescueLab());await p.getByRole('heading',{name:'Export de secours FACTEA'}).waitFor();assert(await btn('Lire la base locale').isDisabled());await p.getByRole('checkbox').check();await btn('Lire la base locale').click();await p.getByText('Versions documentaires : 11',{exact:true}).waitFor();await shots('AFTER-V13-rescue');
 const rescueJsonEvent=p.waitForEvent('download');p.once('dialog',d=>d.accept());await btn('Exporter le JSON de secours').click();const rescueJson=await rescueJsonEvent;await rescueJson.saveAs(out+'/v13-rescue.json');const rescued=JSON.parse(fs.readFileSync(out+'/v13-rescue.json','utf8'));assert.equal(rescued.version,13);assert.deepEqual(rescued.versions,wire.versions);
 await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill('synthetic rescue phrase');await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill('synthetic rescue phrase');const rescueEncEvent=p.waitForEvent('download');await btn('Exporter la copie chiffrée de secours').click();const rescueEnc=await rescueEncEvent;await rescueEnc.saveAs(out+'/v13-rescue.factea');assert(await p.evaluate(v=>window.checkRescueEncrypted(v),{bytes:Array.from(fs.readFileSync(out+'/v13-rescue.factea')),wire}));assert(await p.evaluate(w=>window.recoveredMatches(w),wire));
 console.log('UNIFIED_RECOVERY_UI_PASS',engine,11);
 const names=await p.evaluate(async()=> (await indexedDB.databases()).map(d=>d.name));assert.deepEqual(names.sort(),['factea-docu-lab-app','factea-docu-lab-recovery-encrypted','factea-docu-lab-recovery-json']);assert.deepEqual(errors,[]);fs.writeFileSync(out+'/app-lab.json',JSON.stringify({types:6,geometry,names},null,2));console.log('UNIFIED_APP_PASS',engine,6,geometry.length);
}finally{fs.rmSync(entry,{force:true});await browser?.close();server.kill()}
