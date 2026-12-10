import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,stat,mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {buildScPwa} from './pwa-build.mjs';
const phase=process.argv[2],engine=process.argv[3],out=resolve(process.env.SC_EVIDENCE_ROOT??'sc-polish-p0',phase,engine);
await mkdir(out,{recursive:true});
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const root=resolve(await buildScPwa()),origin='http://127.0.0.1:4189';
const conf=JSON.parse(await readFile('vercel.json','utf8'));
const headers=Object.fromEntries(conf.headers[0].headers.map(h=>[h.key,h.value]));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
const server=createServer(async(req,res)=>{try{if(!['GET','HEAD'].includes(req.method))throw Error('METHOD');const u=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+sep)||!(await stat(p)).isFile())throw Error('PATH');const b=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:b);}catch{res.writeHead(404);res.end();}});
let browser;const results=[];
try{
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(4189,'127.0.0.1',ok)});
 browser=await pw[engine].launch();
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
 const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));context.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url())});
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const shot=async stage=>{const size=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,height:document.documentElement.scrollHeight}));assert.ok(size.width<=size.viewport+1);await page.screenshot({path:resolve(out,view+'-'+stage+'.png'),fullPage:true,animations:'disabled'});results.push({view,stage,...size});};
 try{
 await page.goto(origin+'/');await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});await click('Essayer avec des exemples');
 if(view==='mobile')await click('Ouvrir l’exemple Import et distribution');else await page.locator('.sc-library').getByRole('button',{name:'Import et distribution',exact:true}).click();
 assert.equal(await page.locator('.sc-tag').textContent(),'Simulation');await shot('data');
 if(phase==='after'){await page.locator('.sc-calendar summary').click();await shot('calendar');}
 await click('Revoir les hypothèses');assert.equal(await page.locator('.sc-lab pre').count(),0);assert.equal(await page.getByRole('button',{name:'Calculer et comparer',exact:true}).isDisabled(),true);await shot('review');await click('Expert');assert.equal(await page.locator('.sc-lab pre').count(),0);await click('Afficher le diagnostic technique');assert.equal(await page.locator('[data-sc-diagnostic]').count(),1);assert.equal(JSON.parse(await page.locator('[data-sc-diagnostic]').textContent()).case.kind,'IMPORT_DISTRIBUTION');await shot('diagnostic');await click('Masquer le diagnostic technique');assert.equal(await page.locator('.sc-lab pre').count(),0);await click('Simple');assert.equal(await page.locator('.sc-lab pre').count(),0);await page.getByRole('checkbox').check();await click('Calculer et comparer');assert.equal(await page.locator('[data-sc-profit]:visible').textContent(),'560,00 MAD');await shot('results');const checkBefore=await page.evaluate(()=>window.__scPwaQualification.snapshot());assert.equal(await page.getByRole('button',{name:'Valider en mémoire',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Vérifier le rejeu',exact:true}).count(),0);await click('Vérifier le calcul');await page.getByRole('status').filter({hasText:'Calcul vérifié'}).waitFor();assert.deepEqual(await page.evaluate(()=>window.__scPwaQualification.snapshot()),checkBefore);await page.getByText('Détail des coûts simulés',{exact:true}).click();assert.equal(await page.getByText('Achat du lot',{exact:true}).count(),1);assert.equal(await page.getByText('vatEconomic',{exact:true}).count(),0);await shot('costs');
 if(phase==='after'){const original=await page.locator('[data-sc-peak]:visible').textContent();await click('Modifier et recalculer');const date=page.getByLabel('Encaissement client',{exact:true});if(!await date.isVisible())await page.locator('.sc-calendar summary').click();await date.fill('2026-12-01');await click('Créer un brouillon local');await page.locator('[data-sc-store-status]').filter({hasText:'Brouillon sauvegardé'}).waitFor();await click('Revoir les hypothèses');await page.getByRole('checkbox').check();await click('Calculer et comparer');const changed=await page.locator('[data-sc-peak]:visible').textContent();assert.notEqual(changed,original);assert.equal(changed,'0,00 MAD');await click('Enregistrer et valider');await page.locator('[data-sc-store-status]').filter({hasText:'Simulation validée et sauvegardée'}).waitFor();const snap=await page.evaluate(()=>window.__scPwaQualification.snapshot());const row=snap.simulations.simulations[0];assert.equal(row.draft.calendar.dates.sale,'2026-12-01');await page.reload();const resume=page.locator('[data-sc-resume-id="'+row.id+'"]');await resume.waitFor();assert.ok(!(await resume.textContent()).includes(row.id));assert.ok(!(await resume.getAttribute('aria-label')).includes(row.id));assert.ok((await resume.textContent()).includes('Simulation 1 · Validée'));await shot('library');await resume.click();assert.equal(await page.getByLabel('Encaissement client',{exact:true}).inputValue(),'2026-12-01');assert.deepEqual(await page.evaluate(()=>window.__scPwaQualification.snapshot()),snap);await shot('resumed');const backup=await page.evaluate(()=>window.__scPwaQualification.backupProof());for(const key of ['wrong','tamper','equal','predecessorRefused','unchanged'])assert.equal(backup[key],true,key);}
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await context.close();}
 if(phase==='after'){
  const c=await browser.newContext({viewport}),p=await c.newPage();
  const button=n=>p.getByRole('button',{name:n,exact:true}).click();
  try{
   await p.goto(origin+'/');await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});await button('Essayer avec des exemples');
   await p.getByText('Créer sans données d’exemple',{exact:true}).click();await button('Import vierge');
   await p.locator('.sc-calendar summary').click();assert.deepEqual(await p.locator('.sc-calendar input').evaluateAll(xs=>xs.map(x=>x.value)),['','','','']);
   await button('1 Modèle');
   if(view==='mobile')await button('Ouvrir l’exemple Appels d’offres BPU/DQE');else await p.locator('.sc-library').getByRole('button',{name:'Appels d’offres BPU/DQE',exact:true}).click();
   await p.locator('.sc-calendar summary').click();assert.equal(await p.locator('.sc-calendar input').count(),7);
   await p.getByLabel('Libération de la garantie',{exact:true}).fill('2026-12-01');await button('Revoir les hypothèses');
   await p.getByRole('alert').filter({hasText:'chronologie de la garantie'}).waitFor();
   await p.getByLabel('Libération de la garantie',{exact:true}).fill('2026-12-22');
   await p.getByLabel('Encaissement client',{exact:true}).fill('');await button('Revoir les hypothèses');
   await p.getByRole('alert').filter({hasText:'Complétez le champ requis'}).waitFor();
   await p.getByLabel('Encaissement client',{exact:true}).fill('2026-12-01');
   const size=await p.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,height:document.documentElement.scrollHeight}));assert.ok(size.width<=size.viewport+1);await p.screenshot({path:resolve(out,view+'-tender-calendar.png'),fullPage:true});results.push({view,stage:'tender-calendar',...size});
   await button('Revoir les hypothèses');await p.getByRole('checkbox').check();await button('Calculer et comparer');
   assert.equal(await p.locator('[data-sc-profit]:visible').textContent(),'450,00 MAD');assert.equal(await p.locator('[data-sc-peak]:visible').textContent(),'0,00 MAD');
  }finally{await c.close();}
 }
 }
}finally{await writeFile(resolve(out,'report.json'),JSON.stringify(results,null,2));if(browser)await browser.close();if(server.listening)await new Promise(ok=>server.close(ok));await rm(root,{recursive:true,force:true});}
console.log('VISUAL PASS '+phase+' '+engine+' '+JSON.stringify(results));
