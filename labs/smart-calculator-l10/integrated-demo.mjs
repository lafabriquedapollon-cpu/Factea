// Compare the actual compiled DB15 application with/without opt-in demo, never on a deployed origin.
import assert from 'node:assert/strict';
import {build,preview} from 'vite';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {defaultCompany,newDocument} from '../../src/domain/documents.ts';
import {captureIssuer} from '../../src/domain/issuer.ts';
const engine=process.argv[2],origin='http://127.0.0.1:4191',out='sc-integrated-demo/'+engine;
assert.ok(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),dir=await mkdtemp(join(tmpdir(),'factea-sc-integration-'));
const before=join(dir,'before'),after=join(dir,'after');
const headers=Object.fromEntries(JSON.parse(readFileSync('vercel.json','utf8')).headers[0].headers.map(h=>[h.key,h.value]));
await mkdir(out,{recursive:true});
let server,browser;
const results=[];
const compile=async(flag,root)=>{process.env.VITE_FACTEA_ARCHIVE_ORIGIN=origin;process.env.VITE_FACTEA_SC_INTEGRATED_DEMO=flag;await build({mode:'archive-release',build:{outDir:root,emptyOutDir:true},logLevel:'error'});};
const serve=async(root)=>{server=await preview({mode:'archive-release',build:{outDir:root},preview:{host:'127.0.0.1',port:4191,strictPort:true,headers},logLevel:'error'});};
const stop=async()=>{if(server){const s=server;server=null;await new Promise((ok,bad)=>s.httpServer.close(e=>e?bad(e):ok()));}};
const now=new Date(),year=now.getFullYear(),company={...defaultCompany(year),name:'FACTEA DEMO',address:'Rabat',onboardingCompleted:true};
const doc={...newDocument('FACTURE',20,'',now),id:'sc-integration-invoice',number:'F-'+year+'-001',status:'FINALIZED',finalizedAt:now.toISOString(),client:'CLIENT DEMO',object:'Synthetic',issuerSnapshot:captureIssuer(company),lines:[{id:'sc-integration-line',designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]};
const fixture={version:3,company,documents:[doc],clients:[],catalog:[],counters:[{key:'FACTURE:'+year,last:1}],exportedAt:now.toISOString()};
const readRaw=page=>page.evaluate(async()=>{
 const names=(await indexedDB.databases()).map(x=>({name:x.name,version:x.version})).sort((a,b)=>a.name.localeCompare(b.name));
 const db=await new Promise((ok,bad)=>{const r=indexedDB.open('facture-pwa-production-r9');r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);});
 try{
  const stores=Array.from(db.objectStoreNames).sort();
  const data=await new Promise((ok,bad)=>{const tx=db.transaction(stores,'readonly'),rows={};for(const n of stores){const s=tx.objectStore(n),a=s.getAllKeys(),b=s.getAll();rows[n]=[a,b];}tx.oncomplete=()=>ok(Object.fromEntries(stores.map(n=>[n,[rows[n][0].result,rows[n][1].result]])));tx.onabort=()=>bad(tx.error);});
  const canon=x=>JSON.stringify(x,(_,v)=>v instanceof Uint8Array?{bytes:Array.from(v)}:v instanceof ArrayBuffer?{bytes:Array.from(new Uint8Array(v))}:v);
  return {names,version:db.version,stores,data:canon(data),documents:data.documents[1].length,archives:data.pdfArchives[1].length};
 }finally{db.close();}
});
try{
 await compile('0',before);await compile('1',after);
 browser=await pw[engine].launch();
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block',acceptDownloads:true}),errors=[],external=[],shots=[];
  const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));
  ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!/^(blob:|data:)/.test(r.url()))external.push(r.url());});
  await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')||/^(blob:|data:)/.test(r.request().url())?r.continue():r.abort());
  const btn=name=>page.getByRole('button',{name,exact:true}),click=name=>btn(name).click(),heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
  const cap=async(name)=>{await page.evaluate(()=>document.fonts.ready);const size=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(size.documentWidth<=size.width+1,name+' overflow');await page.screenshot({path:out+'/'+view+'-'+name+'.png',fullPage:true,animations:'disabled'});shots.push({name,...size});};
  try{
   await serve(before);await page.goto(origin);await page.getByLabel('Choisir une sauvegarde JSON').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await page.getByRole('checkbox').check();await click('Récupérer et ouvrir FACTEA');await heading('Tableau de bord');
   // Issue a native fictitious invoice and materialize its archived PDF using normal UI.
   await click('＋ Créer un document');await page.getByRole('dialog',{name:'Nouveau document'}).getByRole('button',{name:'Facture',exact:true}).click();
   await page.getByLabel('Client',{exact:true}).fill('CLIENT ARCHIVE DEMO');await page.getByLabel('Objet',{exact:true}).fill('Synthetic archive');await page.getByRole('textbox',{name:'Désignation 1',exact:true}).fill('Article TEST');await page.getByRole('textbox',{name:'Prix HT',exact:true}).fill('100');page.once('dialog',d=>d.accept());await click('Finaliser');await page.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();await page.getByRole('status').filter({hasText:/Finalisé ·/}).waitFor();
   await click('PDF / Partager');await heading('PDF · V1');await page.locator('canvas[data-ready=true]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();
   await page.reload();await heading('Tableau de bord');await click('Assistant FACTEA');await heading('Assistant FACTEA');assert.equal(await page.getByRole('button',{name:/Smart Calculator/}).count(),0);await cap('BEFORE-assistant');
   const baseline=await readRaw(page);assert.equal(baseline.version,15);assert.equal(baseline.documents,2);assert.equal(baseline.archives,1);
   await stop();await serve(after);await page.goto(origin);await heading('Tableau de bord');await click('Assistant FACTEA');await heading('Assistant FACTEA');await btn('Smart Calculator · simulation').waitFor();await cap('AFTER-assistant');
   assert.deepEqual(await readRaw(page),baseline,'compiled update changed DB15');
   await click('Smart Calculator · simulation');await heading('Choisir un modèle');assert.equal(await page.locator('.sc-tag').textContent(),'Mode démo');assert.equal(await page.getByRole('note').filter({hasText:'aucune sauvegarde durable ni transfert'}).count(),1);await cap('AFTER-library');
   const model=async(name)=>{if(view==='mobile')await click('Ouvrir l’exemple '+name);else await page.locator('.sc-library').getByRole('button',{name,exact:true}).click();await heading('Données du scénario');};
   const calc=async(expected)=>{await click('Revoir les hypothèses');await heading('Revoir les hypothèses');assert.ok(await btn('Calculer et comparer').isDisabled());await page.getByRole('checkbox').check();await click('Calculer et comparer');await heading('Résultats simulés');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),expected);assert.ok(await btn('Enregistrer et valider').isDisabled());assert.equal(await btn('Créer un brouillon local').count(),0);};
   await model('Import et distribution');await cap('AFTER-data');await calc('560,00 MAD');await cap('AFTER-import');
   await click('Modifier et recalculer');await page.getByLabel('Prix central HT / kg',{exact:true}).fill('240');await click('Conserver en mémoire');await page.getByLabel('Prix central HT / kg',{exact:true}).fill('241');await click('1 Modèle');await page.getByRole('button',{name:'Reprendre le brouillon en mémoire',exact:true}).filter({visible:true}).click();assert.equal(await page.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'240');await calc('480,00 MAD');
   await click('Vérifier le calcul');await page.getByRole('status').filter({hasText:'Calcul vérifié'}).waitFor();assert.equal(await page.getByRole('button',{name:'Valider en mémoire',exact:true}).count(),0);assert.deepEqual(await readRaw(page),baseline,'import simulation changed DB15');
   await click('1 Modèle');await model('Appels d’offres BPU/DQE');await calc('450,00 MAD');await cap('AFTER-tender');
   await click('Retour à l’assistant');await heading('Assistant FACTEA');await click('Smart Calculator · simulation');await heading('Choisir un modèle');assert.equal(await page.getByRole('button',{name:'Reprendre le brouillon en mémoire',exact:true}).count(),0);await click('Retour à l’assistant');await heading('Assistant FACTEA');
   assert.deepEqual(await readRaw(page),baseline,'calculator changed a DB15 store or created a DB');
   await page.reload();await heading('Tableau de bord');await click('Assistant FACTEA');await heading('Assistant FACTEA');await btn('Smart Calculator · simulation').waitFor();
   assert.deepEqual(await readRaw(page),baseline,'reload changed DB15');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   results.push({view,status:'PASS',version:baseline.version,documents:baseline.documents,archives:baseline.archives,stores:baseline.stores,dbs:baseline.names,shots});
  }catch(e){results.push({view,status:'FAIL',error:String(e),errors,external,shots});await page.screenshot({path:out+'/'+view+'-FAILURE.png',fullPage:true,timeout:5000}).catch(()=>{});throw e;}
  finally{await ctx.close();await stop();}
 }
}finally{
 await writeFile(out+'/report.json',JSON.stringify({engine,scope:'COMPILED_LOCAL_DB15_TEMPORARY_DEMO',results},null,2));
 console.log('SC_INTEGRATION_REPORT '+JSON.stringify({engine,results}));
 if(browser)await browser.close();await stop();await rm(dir,{recursive:true,force:true});
}
assert.equal(results.length,2);assert.ok(results.every(r=>r.status==='PASS'));
