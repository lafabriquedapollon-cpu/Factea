import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const engine=process.argv[2],{chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH),out=process.env.PROOF;
const origin='http://127.0.0.1:18774',server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18774','--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage({viewport:{width:390,height:844}}),errors=[],geometry=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.route(origin+'/editor-lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/style.css"></head><body><div id="root"></div><script type="module" src="/editor-lab.tsx"></script></body></html>'}));
 await p.route(origin+'/editor-lab.tsx',r=>r.fulfill({contentType:'application/javascript',body:`
 import React from '/node_modules/.vite/deps/react.js';
 import {createRoot} from '/node_modules/.vite/deps/react-dom_client.js';
 import {UnifiedDocumentEditor} from '/src/components/UnifiedDocumentEditor.tsx';
 import {DocumentVersionLabRepository} from '/src/data/documentVersionRepository.ts';
 import {newDocument,defaultCompany} from '/src/domain/documents.ts';
 import {recordSnapshot} from '/src/data/reviewedRecord.ts';
 const repo=new DocumentVersionLabRepository('factea-docu-lab-ui'),root=createRoot(document.getElementById('root'));
 await repo.put('settings',{...defaultCompany(),name:'DEMO',address:'Rabat'},'company');
 window.openLab=async type=>{const d=await repo.finalize({...newDocument(type,20),client:'CLIENT TEST',object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await repo.company());const w=await repo.readVersions();window.currentId=d.id;window.original=recordSnapshot(d);root.render(React.createElement(UnifiedDocumentEditor,{key:d.id,workspace:w,documentId:d.id,company:await repo.company(),onSave:(...args)=>repo.saveVersion(...args),onClose:()=>{}}));};
 window.inspectLab=async()=>{const w=await repo.readVersions(),id=window.currentId;return {same:recordSnapshot(w.documents.find(d=>d.id===id))===window.original,entries:w.versions.native.find(c=>c.documentId===id).entries}};
 await window.openLab('FACTURE');`}));
 await p.goto(origin+'/editor-lab.html');await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor();
 fs.mkdirSync(out,{recursive:true});
 const shots=async name=>{for(const width of [390,430,768]){await p.setViewportSize({width,height:844});await p.evaluate(()=>scrollTo(0,0));const g=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(g.scroll<=g.width+1,JSON.stringify(g));geometry.push({name,...g});await p.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true})}await p.setViewportSize({width:390,height:844})};
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA']){
  if(type!=='FACTURE'){await p.evaluate(t=>window.openLab(t),type);await p.getByRole('heading',{name:'Modifier le document',exact:true}).waitFor()}
  await shots('AFTER-'+type+'-editor');const date=await p.getByLabel('Date réelle',{exact:true}).inputValue();await p.getByLabel('Masquer la date sur le PDF').check();await p.getByLabel('Banque du client',{exact:true}).fill('BANQUE TEST');await p.getByLabel('Motif',{exact:true}).fill('Présentation');await p.getByRole('button',{name:'Enregistrer V2',exact:true}).click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();let state=await p.evaluate(()=>window.inspectLab());assert(state.same);assert.equal(state.entries[1].document.date,date);assert.equal(state.entries[1].presentation.options.hideDate,true);assert.equal(state.entries[1].kind,'PRESENTATION');await shots('AFTER-'+type+'-history');await p.getByRole('button',{name:'Modifier depuis V2',exact:true}).click();await p.getByLabel('Masquer la date sur le PDF').uncheck();await p.getByLabel('Client',{exact:true}).fill('CLIENT REVISION');await p.getByLabel('Motif',{exact:true}).fill('Révision');await p.getByRole('button',{name:'Enregistrer V3',exact:true}).click();await p.getByRole('heading',{name:'Versions du document',exact:true}).waitFor();state=await p.evaluate(()=>window.inspectLab());assert(state.same);assert.equal(state.entries[2].parent,2);assert.equal(state.entries[2].presentation.options.hideDate,false);assert.equal(state.entries[2].kind,type==='FACTURE'?'RECTIFICATION_PROPOSAL':'COMMERCIAL_REVISION');assert.equal(state.entries[1].presentation.options.clientBankName,'BANQUE TEST');
 }
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/geometry.json',JSON.stringify(geometry,null,2));console.log('UNIFIED_EDITOR_PASS',engine,geometry.length);
}finally{await browser?.close();server.kill()}
