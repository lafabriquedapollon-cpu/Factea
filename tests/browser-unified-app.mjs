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
 createRoot(document.getElementById('root')).render(React.createElement(App,{labRepository:repo}));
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
  await p.getByLabel('Rechercher un document').fill(d.number);const row=p.locator('.history-row').filter({has:p.getByText(new RegExp(' · CLIENT LAB '+type+'await p.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();
  for(const old of ['Corriger la facture','Modifier la présentation','Historique des versions'])assert.equal(await btn(old).count(),0);
  assert(await btn('PDF / Partager').isDisabled());
  await shots('AFTER-'+type+'-actions');
  if(type==='CANCELLED'){assert.equal(await btn('Modifier').count(),0);await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();assert(await btn('Modifier depuis V1').isDisabled());}
  else{
   await btn('Modifier').click();await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor();await p.getByLabel('Masquer la date sur le PDF').check();await p.getByLabel('Motif',{exact:true}).fill('Saisie lab');await btn('Enregistrer V2').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();const state=await p.evaluate(type=>window.inspectApp(type),type);assert(state.same);assert.equal(state.entries.length,2);assert(state.entries[1].presentation.options.hideDate);await shots('AFTER-'+type+'-versions');
   await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();await p.getByText('V2 · Présentation',{exact:true}).waitFor();
  }
  await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Retour').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Accueil').click();await p.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();
 }
 const names=await p.evaluate(async()=> (await indexedDB.databases()).map(d=>d.name));assert.deepEqual(names,['factea-docu-lab-app']);assert.deepEqual(errors,[]);fs.writeFileSync(out+'/app-lab.json',JSON.stringify({types:6,geometry,names},null,2));console.log('UNIFIED_APP_PASS',engine,6,geometry.length);
}finally{fs.rmSync(entry,{force:true});await browser?.close();server.kill()}
))}).filter({has:p.getByText(new RegExp('^'+d.number+' · '))});assert.equal(await row.count(),1,'exact document row: '+type+' '+d.number);await row.click();await p.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();
  for(const old of ['Corriger la facture','Modifier la présentation','Historique des versions'])assert.equal(await btn(old).count(),0);
  assert(await btn('PDF / Partager').isDisabled());
  await shots('AFTER-'+type+'-actions');
  if(type==='CANCELLED'){assert.equal(await btn('Modifier').count(),0);await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();assert(await btn('Modifier depuis V1').isDisabled());}
  else{
   await btn('Modifier').click();await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor();await p.getByLabel('Masquer la date sur le PDF').check();await p.getByLabel('Motif',{exact:true}).fill('Saisie lab');await btn('Enregistrer V2').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();const state=await p.evaluate(type=>window.inspectApp(type),type);assert(state.same);assert.equal(state.entries.length,2);assert(state.entries[1].presentation.options.hideDate);await shots('AFTER-'+type+'-versions');
   await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Versions').click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();await p.getByText('V2 · Présentation',{exact:true}).waitFor();
  }
  await p.locator('.unified-document-editor').getByRole('button',{name:'Retour',exact:true}).click();await btn('Retour').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Accueil').click();await p.getByRole('heading',{name:'Tableau de bord',exact:true}).waitFor();
 }
 const names=await p.evaluate(async()=> (await indexedDB.databases()).map(d=>d.name));assert.deepEqual(names,['factea-docu-lab-app']);assert.deepEqual(errors,[]);fs.writeFileSync(out+'/app-lab.json',JSON.stringify({types:6,geometry,names},null,2));console.log('UNIFIED_APP_PASS',engine,6,geometry.length);
}finally{fs.rmSync(entry,{force:true});await browser?.close();server.kill()}
