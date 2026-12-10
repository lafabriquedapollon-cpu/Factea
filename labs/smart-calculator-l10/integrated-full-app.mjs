// I2B1: full App on fixed synthetic DB16, exact archive routing and encrypted V15 copy.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {resolve,sep,extname} from 'node:path';
import {mkdir,rm,writeFile,readFile,stat} from 'node:fs/promises';
import {buildScPwa} from './pwa-build.mjs';
const engine=process.argv[2],origin='http://127.0.0.1:4189',out='sc-integrated-full-app/'+engine;
assert.ok(['chromium','webkit'].includes(engine));
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.map(h=>[h.key,h.value]));
await mkdir(out,{recursive:true});
let root,server,browser;const results=[];
try{
 process.env.VITE_FACTEA_SC_ASSISTANT_HARNESS='1';
 process.env.VITE_FACTEA_SC_FULL_APP_HARNESS='1';
 root=resolve(await buildScPwa());
 delete process.env.VITE_FACTEA_SC_ASSISTANT_HARNESS;
 delete process.env.VITE_FACTEA_SC_FULL_APP_HARNESS;
 assert.ok(root.includes('factea-sc-pwa-qualification-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
server=createServer(async(req,res)=>{
 try{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
  const url=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!p.startsWith(root+sep)||!(await stat(p)).isFile()){res.writeHead(404);res.end();return;}
  const bytes=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end();}
});
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(4189,'127.0.0.1',ok)});
 const manifest=JSON.parse(await readFile(resolve(root,'precache.json'),'utf8'));
 for(const f of manifest.manifest){const r=await fetch(origin+f.url);assert.equal(r.status,200);assert.equal(r.headers.get('content-encoding'),null);assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())).toString('hex'),f.sha256,'HTTP bytes '+f.url);}
 console.log('SC_INTEGRATED_FULL_APP_HTTP_HASHES '+manifest.manifest.length);

 browser=await pw[engine].launch();
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
  const ctx=await browser.newContext({viewport}),page=await ctx.newPage(),errors=[],external=[],shots=[];
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')console.log('SC_I2A_CONSOLE '+m.text().slice(0,600))});
  ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')||!['GET','HEAD'].includes(r.method()))external.push(r.method()+' '+r.url())});
  const btn=n=>page.getByRole('button',{name:n,exact:true}),click=n=>btn(n).click(),heading=n=>page.getByRole('heading',{name:n,exact:true}).waitFor();
  const snapshot=()=>page.evaluate(()=>window.__scPwaQualification.snapshot());
  const dbs=()=>page.evaluate(async()=> (await indexedDB.databases()).sort((a,b)=>a.name.localeCompare(b.name)));
  const cap=async stage=>{const g=await page.evaluate(()=>({width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight}));assert.ok(g.documentWidth<=g.width+1,stage+' overflow');await page.screenshot({path:out+'/'+view+'-'+stage+'.png',fullPage:true,animations:'disabled'});shots.push({stage,...g});};
  try{
   await page.goto(origin+'/',{waitUntil:'load'});await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
   const cached=await page.evaluate(async({cache,manifest})=>{const c=await caches.open(cache);for(const f of manifest){const r=await c.match(f.url);if(!r)throw Error('Missing '+f.url);const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');if(h!==f.sha256)throw Error('Hash '+f.url);}return manifest.length;},manifest);assert.equal(cached,manifest.manifest.length);
   assert.deepEqual(await dbs(),[]);await click('Essayer une migration fictive');await heading('Sécuriser votre historique');await btn('Exporter la copie chiffrée').waitFor();await cap('migration-before');
   const predecessor=await page.evaluate(()=>window.__scPwaQualification.predecessorSnapshot());
   const migrationDbs=await dbs();assert.equal(migrationDbs.find(x=>x.name==='factea-docu-lab-u3c-sc16-pwa-main').version,15);assert.equal(await page.getByRole('button',{name:'Assistant FACTEA',exact:true}).count(),0);
   await page.reload();await heading('Sécuriser votre historique');await btn('Exporter la copie chiffrée').waitFor();assert.equal(await page.evaluate(()=>window.__scPwaQualification.predecessorSnapshot()),predecessor);
   const mp='synthetic-migration-copy';await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(mp);await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(mp);const md=page.waitForEvent('download');await click('Exporter la copie chiffrée');const mpath=out+'/'+view+'-before-migration.factea';await(await md).saveAs(mpath);const mb=await readFile(mpath);assert.ok(mb.length>0);
   const chooseMigration=async data=>{await page.getByLabel('Sélectionner la copie enregistrée').setInputFiles({name:'before.factea',mimeType:'application/octet-stream',buffer:data});await page.getByLabel('Phrase secrète de la copie').waitFor();};
   await chooseMigration(mb);assert.ok(await btn('Vérifier et migrer').isDisabled());await page.getByLabel('Phrase secrète de la copie').fill('wrong-secret');await page.getByRole('checkbox').check();await click('Vérifier et migrer');await page.getByRole('alert').waitFor();assert.equal(await page.evaluate(()=>window.__scPwaQualification.predecessorSnapshot()),predecessor);assert.deepEqual(await dbs(),migrationDbs);
   const tamperedMigration=Buffer.from(mb);tamperedMigration[tamperedMigration.length-1]^=1;await chooseMigration(tamperedMigration);await page.getByLabel('Phrase secrète de la copie').fill(mp);await page.getByRole('checkbox').check();await click('Vérifier et migrer');await page.getByRole('alert').waitFor();assert.equal(await page.evaluate(()=>window.__scPwaQualification.predecessorSnapshot()),predecessor);assert.deepEqual(await dbs(),migrationDbs);
   await chooseMigration(mb);await page.getByLabel('Phrase secrète de la copie').fill(mp);await page.getByRole('checkbox').check();await cap('migration-confirm');await click('Vérifier et migrer');await heading('Tableau de bord');assert.equal((await snapshot()).archive,predecessor);await cap('dashboard');await click('Assistant FACTEA');await heading('Assistant FACTEA');await cap('assistant');
   const initial=await snapshot(),initialDbs=await dbs();assert.equal(initial.archives,1);assert.equal(initial.simulations.simulations.length,0);
   assert.equal(initialDbs.find(x=>x.name==='factea-docu-lab-u3c-sc16-pwa-main').version,16);
   assert.ok(!initialDbs.some(x=>x.name==='facture-pwa-production-r9'));
   await click('Smart Calculator · simulation');await heading('Choisir un modèle');await cap('library');
   assert.equal(await page.getByText('Mes simulations',{exact:true}).count(),1);
   if(view==='mobile')await click('Ouvrir l’exemple Import et distribution');else await page.locator('.sc-library').getByRole('button',{name:'Import et distribution',exact:true}).click();
   await heading('Données du scénario');await cap('data');assert.deepEqual(await snapshot(),initial);
   await click('Revoir les hypothèses');assert.ok(await btn('Calculer et comparer').isDisabled());await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'560,00 MAD');assert.deepEqual(await snapshot(),initial);
   await click('Modifier et recalculer');await click('Créer un brouillon local');await page.locator('[data-sc-store-status]').filter({hasText:'Brouillon sauvegardé'}).waitFor();await page.getByLabel('Prix central HT / kg',{exact:true}).fill('240');await page.waitForFunction(async()=> (await window.__scPwaQualification.snapshot()).simulations.simulations[0]?.draft.price==='240');
   await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'480,00 MAD');await click('Enregistrer et valider');await page.locator('[data-sc-store-status]').filter({hasText:'Simulation validée et sauvegardée'}).waitFor();await cap('saved');
   const saved=await snapshot(),row=saved.simulations.simulations[0];assert.equal(row.versions.length,1);assert.equal(saved.archive,initial.archive);assert.deepEqual(await dbs(),initialDbs);
   await click('Retour à l’assistant');await heading('Assistant FACTEA');await click('Smart Calculator · simulation');await heading('Choisir un modèle');await page.locator('[data-sc-resume-id="'+row.id+'"]').click();assert.equal(await page.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'240');assert.deepEqual(await snapshot(),saved);
   await page.reload();await heading('Tableau de bord');await click('Assistant FACTEA');await heading('Assistant FACTEA');await click('Smart Calculator · simulation');await heading('Choisir un modèle');await page.locator('[data-sc-resume-id="'+row.id+'"]').click();assert.equal(await page.getByLabel('Prix central HT / kg',{exact:true}).inputValue(),'240');await cap('resumed');assert.ok(await page.getByText('Brouillon prêt pour revue',{exact:true}).isVisible());assert.deepEqual(await snapshot(),saved);assert.deepEqual(await dbs(),initialDbs);
// Verify the existing native archived PDF through the actual history and viewer.
   await click('Retour à l’assistant');await heading('Assistant FACTEA');await click('Retour');await heading('Tableau de bord');
   await click('Documents');await heading('Historique');await click('Tous');await page.getByLabel('Rechercher un document').fill('CLIENT FICTIF');
   await page.locator('.history-row').filter({hasText:'Facture · CLIENT FICTIF'}).click();
   await page.getByText('Document verrouillé · les données originales ne sont plus modifiables.',{exact:true}).waitFor();
   await click('PDF / Partager');await heading('PDF · V1');await page.locator('canvas[data-ready=true]').waitFor();await page.getByText('PDF archivé · empreinte SHA-256 vérifiée.',{exact:false}).waitFor();await cap('pdf');
   const pdfDownload=page.waitForEvent('download');await page.getByRole('link',{name:'Télécharger PDF',exact:true}).click();const pdfFile=await pdfDownload;const pdfPath=out+'/'+view+'-archive.pdf';await pdfFile.saveAs(pdfPath);const archived=JSON.parse(saved.archive).archives[0];const pdfBytes=await readFile(pdfPath);assert.equal(createHash('sha256').update(pdfBytes).digest('hex'),archived.sha);assert.deepEqual(pdfBytes,Buffer.from(archived.b64,'base64'));assert.deepEqual(await snapshot(),saved);
   await page.reload();await heading('Tableau de bord');await click('Réglages');await page.getByText('Sauvegardes et restauration',{exact:true}).click();await heading('Sauvegarde locale');await cap('backup');
   assert.equal(await btn('Exporter la sauvegarde').count(),0);assert.equal(await page.getByLabel('Choisir une sauvegarde JSON').count(),0);
   const pass='synthetic-full-app-copy';
   await click('Exporter une copie chiffrée');await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);
   const dl=page.waitForEvent('download');await click('Créer la sauvegarde chiffrée');const copyPath=out+'/'+view+'-copy.factea';await(await dl).saveAs(copyPath);await page.getByText('Copie chiffrée V15 créée et déchiffrement vérifié.',{exact:true}).waitFor();
   const bytes=await readFile(copyPath),copyProof=await page.evaluate(({bytes,pass})=>window.__scPwaQualification.verifyFullCopy(bytes,pass),{bytes:Array.from(bytes),pass});
   assert.deepEqual(copyProof,{payload:15,archiveEqual:true,registryEqual:true,archives:1,simulations:1});
   const fileInput=()=>page.getByLabel('Choisir une sauvegarde chiffrée'),unlock=()=>page.getByLabel('Phrase secrète de la copie');
   const select=async data=>{await fileInput().setInputFiles({name:'synthetic.factea',mimeType:'application/octet-stream',buffer:data});await unlock().waitFor();};
   await select(bytes);await unlock().fill('incorrect-password');await click('Déchiffrer et vérifier');await page.locator('.backup-panel [role=alert]').waitFor();assert.equal(await btn('Restaurer la sauvegarde').count(),0);assert.deepEqual(await snapshot(),saved);
   await click('Annuler la sélection');const altered=Buffer.from(bytes);altered[altered.length-1]^=1;
   await select(altered);await unlock().fill(pass);await click('Déchiffrer et vérifier');await page.locator('.backup-panel [role=alert]').waitFor();assert.equal(await btn('Restaurer la sauvegarde').count(),0);assert.deepEqual(await snapshot(),saved);
   await click('Annuler la sélection');await select(bytes);await unlock().fill(pass);await click('Déchiffrer et vérifier');await page.getByText('Copie V15 à confirmer',{exact:true}).waitFor();assert.ok(await btn('Restaurer la sauvegarde').isDisabled());await cap('review');
   await page.getByLabel('Je confirme la restauration après avoir conservé une copie.').check();await click('Restaurer la sauvegarde');await heading('Tableau de bord');await page.getByRole('status').filter({hasText:'Sauvegarde restaurée'}).waitFor();assert.deepEqual(await snapshot(),saved);assert.deepEqual(await dbs(),initialDbs);
   // Changed business restore: add a synthetic draft, then restore the prior snapshot.
   const changed=await page.evaluate(pass=>window.__scPwaQualification.businessRestoreFixture(pass),pass);
   const settings=async()=>{await click('Réglages');await page.getByText('Sauvegardes et restauration',{exact:true}).click();await heading('Sauvegarde locale');};
   let exportNum=0;
   const exportCurrent=async()=>{await click('Exporter une copie chiffrée');await page.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await page.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const dl=page.waitForEvent('download');await click('Créer la sauvegarde chiffrée');await(await dl).saveAs(out+'/'+view+'-pre-restore-'+(++exportNum)+'.factea');await page.getByText('Copie chiffrée V15 créée et déchiffrement vérifié.',{exact:true}).waitFor();};
   const reviewCopy=async data=>{await select(data);await unlock().fill(pass);await click('Déchiffrer et vérifier');await page.getByText('Copie V15 à confirmer',{exact:true}).waitFor();};
   const confirmRestore=async()=>{await page.getByLabel('Je confirme la restauration après avoir conservé une copie.').check();await click('Restaurer la sauvegarde');await heading('Tableau de bord');await page.getByRole('status').filter({hasText:'Sauvegarde restaurée'}).waitFor();};
   await settings();await reviewCopy(Buffer.from(changed.bytes));
   assert.ok(await page.getByText('Données métier modifiées. Des brouillons, fiches et réglages peuvent être remplacés.',{exact:true}).isVisible());assert.ok(await btn('Restaurer la sauvegarde').isDisabled());assert.ok(await page.getByLabel('Je confirme la restauration après avoir conservé une copie.').isDisabled());assert.deepEqual(await snapshot(),saved);
   await exportCurrent();assert.ok(await page.getByText('Copie chiffrée de la base actuelle vérifiée ; confirmez que vous l’avez conservée.',{exact:true}).isVisible());await cap('changed-review');assert.equal(await page.locator('.settings-actions').evaluate(el=>getComputedStyle(el).position),'static');assert.deepEqual(await snapshot(),saved);await confirmRestore();
   const added=await snapshot(),oldArchive=JSON.parse(saved.archive),newArchive=JSON.parse(added.archive);
   assert.equal(newArchive.base.documents.length,oldArchive.base.documents.length+1);assert.ok(newArchive.base.documents.some(x=>x.id===changed.draftId));assert.deepEqual(newArchive.base.documents.filter(x=>x.id!==changed.draftId),oldArchive.base.documents);assert.deepEqual(newArchive.base.counters,oldArchive.base.counters);assert.deepEqual(newArchive.archives,oldArchive.archives);assert.deepEqual(added.simulations,saved.simulations);
   await settings();await reviewCopy(bytes);assert.ok(await btn('Restaurer la sauvegarde').isDisabled());assert.equal(await page.locator('.sc-v15-impact dd').first().textContent(),'1 / 0');assert.deepEqual(await snapshot(),added);
   await exportCurrent();await confirmRestore();assert.deepEqual(await snapshot(),saved);assert.deepEqual(await dbs(),initialDbs);
   const proof=await page.evaluate(()=>window.__scPwaQualification.backupProof());
   for(const k of ['wrong','tamper','equal','predecessorRefused','unchanged'])assert.equal(proof[k],true,k);assert.equal(proof.archives,1);
   assert.deepEqual(await snapshot(),saved);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   results.push({view,status:'PASS',schema:16,backupPayload:15,archiveUnchanged:true,savedVersions:row.versions.length,backupProof:proof,copyProof,migrationPreserved:true,migrationWrongPasswordRefused:true,migrationTamperRefused:true,changedBusinessRestore:true,oldDraftRemovedWithReview:true,exactPdfSha:archived.sha,shots});
  }catch(e){results.push({view,status:'FAIL',error:String(e),errors,external,shots});await page.screenshot({path:out+'/'+view+'-FAILURE.png',fullPage:true,timeout:5000}).catch(()=>{});throw e;}finally{await ctx.close();}
 }
}finally{
 await writeFile(out+'/report.json',JSON.stringify({engine,scope:'ISOLATED_FULL_APP_DB16_V15_ONLY',results},null,2));
 console.log('SC_INTEGRATED_FULL_APP_REPORT '+JSON.stringify({engine,results}));
 if(browser)await browser.close();if(server?.listening)await new Promise(ok=>server.close(ok));if(root)await rm(root,{recursive:true,force:true});
}
assert.equal(results.length,2);assert.ok(results.every(r=>r.status==='PASS'));
