import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {defaultCompany,newDocument,localDate} from '../src/domain/documents.ts';
import {captureIssuer} from '../src/domain/issuer.ts';
import {parseBackup} from '../src/data/backup.ts';
const engine=process.argv[2],out=process.env.PROOF;
fs.mkdirSync(out,{recursive:true});
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
const headers=Object.fromEntries(JSON.parse(fs.readFileSync('vercel.json')).headers[0].headers.map(h=>[h.key,h.value]));
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.gz':'application/gzip'};
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();res.writeHead(200,{...headers,'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(fs.readFileSync(f))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await(engine==='webkit'?webkit:chromium).launch();
const errors=[],external=[],geometry=[],checks=[];
const now=new Date(),today=localDate(now),year=Number(today.slice(0,4)),ts=now.toISOString();
const c={...defaultCompany(year),name:'FACTEA DEMO',address:'Adresse fictive Rabat',ice:'000000000000001',bankName:'Banque fictive',rib:'000000000000000000000001',onboardingCompleted:true};
const client={id:'client-demo',name:'Client DEMO',company:'Client DEMO',address:'Adresse fictive',ice:'000000000000002',ifNumber:'',phone:'',email:'',usageCount:2,createdAt:ts,updatedAt:ts};
const make=(type,num)=>{const d=newDocument(type,20,'',now);return {...d,client:client.name,clientId:client.id,clientAddress:client.address,clientIce:client.ice,object:'Fournitures de démonstration',number:num,status:'FINALIZED',finalizedAt:ts,issuerSnapshot:captureIssuer(c),lines:[{...d.lines[0],designation:'Article de démonstration',quantity:2,unitPriceHT:100}],showDateOnPdf:true}};
const invoice=make('FACTURE','F-'+year+'-001'),bl=make('BL','BL-'+year+'-001');
const missing={...make('FACTURE','F-'+year+'-002'),issuerSnapshot:captureIssuer({...c,bankName:''})},legacy={...make('BL','BL-'+year+'-002'),issuerSnapshot:undefined};
const bankBefore=process.env.BANK_BEFORE==='1',clientBankBefore=process.env.CLIENT_BANK_BEFORE==='1';
const fixture=parseBackup({version:4,company:c,documents:[invoice,bl,missing,legacy],clients:[client],catalog:[],counters:[],ledger:{version:1,revision:0,suppliers:[],expenses:[]}});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
await ctx.route('**/*',r=>{if(r.request().url().startsWith(origin)||/^(blob:|data:)/.test(r.request().url()))return r.continue();external.push(r.request().url());return r.abort()});
await ctx.addInitScript(()=>{Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__shareProof={title:data.title,text:data.text,name:data.files[0].name,size:data.files[0].size,bytes:Array.from(new Uint8Array(await data.files[0].arrayBuffer()))};}})});
const p=await ctx.newPage();
const snapshot=()=>p.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('facture-pwa-production-r9',10);r.onupgradeneeded=()=>{r.transaction.abort();reject(Error('Unexpected upgrade'))};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});try{const names=['documents','settings','clients','catalog','counters'];return await Promise.all(names.map(n=>new Promise((resolve,reject)=>{const r=db.transaction(n,'readonly').objectStore(n).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})))}finally{db.close()}});
const downloadPdf=async(name,file)=>{const event=p.waitForEvent('download');await p.getByRole('link',{name:'Télécharger PDF'}).click();const d=await event;assert.equal(d.suggestedFilename(),file);await d.saveAs(out+'/'+name+'.pdf')};p.on('pageerror',e=>errors.push(e.message));
const btn=n=>p.getByRole('button',{name:n,exact:true});
async function shots(name){for(const width of [390,430,768]){await p.setViewportSize({width,height:844});await p.evaluate(()=>scrollTo(0,0));const g=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(g.scroll<=g.width+1,'horizontal overflow');geometry.push({name,...g});await p.screenshot({path:out+'/'+name+'-'+width+'.png',fullPage:true});}await p.setViewportSize({width:390,height:844});}
try{
 await p.goto(origin);await p.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'demo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await p.getByRole('checkbox').check();await btn('Récupérer et ouvrir FACTEA').click();await p.getByRole('heading',{name:'Tableau de bord'}).waitFor();
 const original=await snapshot();
 if(!bankBefore)for(const d of clientBankBefore?[invoice]:[invoice,bl]){
  await btn('Documents').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Tous').click();await p.getByLabel('Rechercher un document').fill(d.number);const row=p.locator('.history-row').filter({hasText:d.number});await row.waitFor();assert.equal(await row.count(),1);await row.click();
  await p.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();
  assert(await p.getByLabel('Date',{exact:true}).isDisabled());if(d.type==='BL')assert(await p.getByLabel('Afficher la date sur le PDF').isDisabled());
  assert.equal(await btn('Modifier la présentation').count(),1);await shots(d.type+'-editor');
  await btn('Aperçu PDF').click();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await shots(d.type+'-pdf');
  const download=p.waitForEvent('download');await p.getByRole('link',{name:'Télécharger PDF'}).click();await (await download).saveAs(out+'/'+d.type+'-original.pdf');
  await btn("Retour à l'éditeur").click();await btn('Modifier la présentation').click();
  await p.getByRole('region',{name:'Personnaliser la copie PDF'}).waitFor();
  if(clientBankBefore){assert.equal(await p.getByRole('textbox',{name:'Banque du client',exact:true}).count(),0);await shots('client-bank-before-panel');assert.deepEqual(await snapshot(),original);checks.push({clientBankBefore:true});break;}
  await p.getByLabel('Afficher les observations',{exact:true}).check();await p.getByLabel('Observations',{exact:true}).fill('NOTE UNIQUE DE TEST');
  await p.getByLabel('Ajouter le nom de la banque de l’émetteur',{exact:true}).check();await p.getByLabel('Ajouter le RIB',{exact:true}).check();await p.getByLabel('Ajouter l’ICE',{exact:true}).check();
  await p.getByLabel('Position des observations').selectOption('above');
  const hide=p.getByLabel('Laisser la date vide',{exact:true});if(d.type==='BL')await hide.check();else {assert.equal(await hide.count(),1);assert.equal(await hide.isChecked(),false);}
  assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);assert.equal(await btn('Partager PDF + texte').count(),0);assert(await btn('Modifier la présentation').isDisabled());await shots(d.type+'-panel');await btn('Générer la copie PDF').click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await shots(d.type+'-above');
  await downloadPdf(d.type+'-above',d.number+'-copie-personnalisee.pdf');
  assert.equal(await p.getByRole('region',{name:'Personnaliser la copie PDF'}).count(),0);await btn('Modifier la présentation').click();const note=p.getByRole('textbox',{name:'Observations',exact:true});await note.waitFor();assert.equal(await note.inputValue(),'NOTE UNIQUE DE TEST');await note.fill(' ');await btn('Générer la copie PDF').click();assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);assert.equal(await btn('Partager PDF + texte').count(),0);assert(await p.getByText('Texte vide, trop long ou caractères non pris en charge',{exact:false}).isVisible());await note.fill('NOTE UNIQUE DE TEST');await p.getByLabel('Position des observations').selectOption('below');assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);await btn('Générer la copie PDF').click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await shots(d.type+'-below');await downloadPdf(d.type+'-below',d.number+'-copie-personnalisee.pdf');
  await btn('Partager PDF + texte').click();await p.getByText('Partage demandé au système.',{exact:true}).waitFor();const shared=await p.evaluate(()=>window.__shareProof);assert.equal(shared.name,d.number+'-copie-personnalisee.pdf');assert(shared.title.startsWith('Copie personnalisée'));assert(shared.text.startsWith('Copie personnalisée'));assert.deepEqual(Buffer.from(shared.bytes),fs.readFileSync(out+'/'+d.type+'-below.pdf'));await btn('Modifier la présentation').click();
  if(d.type==='FACTURE'){
   await hide.check();assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);
   await btn('Générer la copie PDF').click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});
   assert(await p.getByText('COPIE NON FISCALE — non justificative.',{exact:false}).isVisible());assert.equal(await p.locator('.share-details').count(),0);
   await shots('FACTURE-non-fiscale');await downloadPdf('FACTURE-non-fiscale',d.number+'-copie-non-fiscale.pdf');
   await p.evaluate(()=>{window.__shareProof=null});await btn('Partager PDF + texte').click();await p.waitForFunction(()=>window.__shareProof!==null);const copy=await p.evaluate(()=>window.__shareProof);
   assert.equal(copy.name,d.number+'-copie-non-fiscale.pdf');assert(copy.title.startsWith('Copie non fiscale'));assert(copy.text.includes('NON FISCALE'));assert.deepEqual(Buffer.from(copy.bytes),fs.readFileSync(out+'/FACTURE-non-fiscale.pdf'));
   await btn('Modifier la présentation').click();
  }
  await btn("Revenir au document d'origine").click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await downloadPdf(d.type+'-reset',d.number+'.pdf');
  if(d.type==='FACTURE'){
   await btn('Modifier la présentation').click();const clientBank=p.getByRole('textbox',{name:'Banque du client',exact:true});await clientBank.waitFor();assert.equal(await clientBank.inputValue(),'');await clientBank.fill('CIH Bank CLIENT TEST');await p.getByLabel('Laisser la date vide',{exact:true}).check();await shots('client-bank-after-panel');assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);await btn('Générer la copie PDF').click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await shots('client-bank-after-pdf');await downloadPdf('FACTURE-client-bank',d.number+'-copie-non-fiscale.pdf');await btn('Modifier la présentation').click();await btn("Revenir au document d'origine").click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await downloadPdf('FACTURE-client-bank-reset',d.number+'.pdf');assert.deepEqual(await snapshot(),original);checks.push({clientBank:true,blankDate:true,dbUnchanged:true});
  }
  assert.deepEqual(await snapshot(),original);checks.push({type:d.type,locked:true,dateDisabled:true,pdf:true,dbUnchanged:true,staleExportBlocked:true,sharePayloadExact:true});await btn("Retour à l'éditeur").click();await btn('Retour').click();
 }
 if(!clientBankBefore)for(const [name,d] of [['BANK-missing',missing],['BANK-legacy',legacy]]){
  await btn('Documents').click();await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();await btn('Tous').click();await p.getByLabel('Rechercher un document').fill(d.number);const row=p.locator('.history-row').filter({hasText:d.number});await row.waitFor();assert.equal(await row.count(),1);await row.click();
  await btn('Aperçu PDF').click();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await downloadPdf(name+'-original',d.number+'.pdf');await btn("Retour à l'éditeur").click();await btn('Modifier la présentation').click();
  const panel=p.getByRole('region',{name:'Personnaliser la copie PDF'});await panel.waitFor();const bank=p.getByLabel('Ajouter le nom de la banque de l’émetteur',{exact:true});
  if(bankBefore){assert(await bank.isDisabled());await shots(name+'-disabled');checks.push({name,beforeDisabled:true});await btn("Retour à l'éditeur").click();await btn('Retour').click();continue}
  assert(await bank.isEnabled());await bank.check();const confirm=p.getByLabel('Je confirme le nom de la banque et sa cohérence avec le RIB',{exact:true});await confirm.waitFor();
  assert.equal(await p.getByRole('link',{name:'Télécharger PDF'}).count(),0);await btn('Générer la copie PDF').click();await p.getByRole('alert').filter({hasText:'Confirmez la banque'}).waitFor();
  if(d.id===missing.id){
   const field=p.getByRole('textbox',{name:'Nom de la banque',exact:true});await field.waitFor();assert.equal(await field.inputValue(),'');await confirm.check();await btn('Générer la copie PDF').click();await p.getByRole('alert').filter({hasText:'Renseignez un nom de banque valide'}).waitFor();await field.fill('Banque AJOUT MANUEL');assert.equal(await confirm.isChecked(),false);assert(await p.getByLabel('Ajouter le RIB',{exact:true}).isEnabled());
  }else{assert.equal(await p.getByRole('textbox',{name:'Nom de la banque',exact:true}).count(),0);await p.getByText('Banque des réglages actuels : Banque fictive',{exact:true}).waitFor();assert(await p.getByLabel('Ajouter le RIB',{exact:true}).isDisabled());assert(await p.getByLabel('Ajouter l’ICE',{exact:true}).isDisabled())}
  await confirm.check();await shots(name+'-panel');await btn('Générer la copie PDF').click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await p.locator('canvas[data-ready=true]').first().waitFor({timeout:30000});await shots(name+'-copy');await downloadPdf(name+'-copy',d.number+'-copie-personnalisee.pdf');
  await btn('Modifier la présentation').click();if(d.id===missing.id)assert.equal(await p.getByRole('textbox',{name:'Nom de la banque',exact:true}).inputValue(),'Banque AJOUT MANUEL');await btn("Revenir au document d'origine").click();await p.getByRole('link',{name:'Télécharger PDF'}).waitFor();await downloadPdf(name+'-reset',d.number+'.pdf');assert.deepEqual(await snapshot(),original);checks.push({name,bankEnabled:true,confirmationRequired:true,dbUnchanged:true});await btn("Retour à l'éditeur").click();await btn('Retour').click();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 fs.writeFileSync(out+'/report.json',JSON.stringify({pass:true,engine,checks,geometry,errors,external},null,2));
 console.log('DOCUMENT_PRESENTATION_AFTER PASS',JSON.stringify(checks));
}catch(e){await p.screenshot({path:out+'/failure.png',fullPage:true}).catch(()=>{});fs.writeFileSync(out+'/failure.json',JSON.stringify({error:String(e),checks,geometry,body:await p.locator('body').innerText().catch(()=>''),errors,external},null,2));throw e;}finally{await ctx.close();await browser.close();server.close();}
