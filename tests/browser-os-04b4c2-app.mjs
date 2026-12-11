import assert from 'node:assert/strict';
import {build,preview} from 'vite';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
import {createServer} from 'node:http';
import {decryptSimulationBackup,decryptOsBackup} from '../src/data/encryptedBackup.ts';
import {archiveWireContent} from '../src/data/archiveBackup.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),out=resolve(process.env.OS_EVIDENCE),origin='http://127.0.0.1:4195',oldOrigin='http://127.0.0.1:4193',name='factea-docu-lab-u3c-sc16-os04-app',pass='synthetic-production-release';
const bytes=await readFile(process.env.OS_V15_MOBILE),fixture=await decryptSimulationBackup(new Uint8Array(bytes),pass);
const dir=await mkdtemp(join(tmpdir(),'factea-os17-app-')),baseline=join(dir,'baseline'),next=join(dir,'factea-os17-app-build'),helper=join(dir,'helper');
await mkdir(out,{recursive:true});let browser,oldServer,newServer,unavailable=false,deniedRequests=0;const report={engine,status:'FAIL',views:[],phase:'build-baseline'};
const assertCore=(a,b)=>{assert.equal(archiveWireContent(a.archive),archiveWireContent(b.archive));assert.equal(recordSnapshot(a.simulations),recordSnapshot(b.simulations))};
try{
 process.env.VITE_FACTEA_SC_RELEASE_ORIGIN=oldOrigin;
 execFileSync(process.execPath,['scripts/build-sc-release.mjs',baseline],{stdio:'inherit'});
 oldServer=await preview({build:{outDir:baseline},preview:{host:'127.0.0.1',port:4193,strictPort:true},logLevel:'error'});
 browser=await pw[engine].launch();
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
  const ctx=await browser.newContext({viewport,acceptDownloads:true}),p=await ctx.newPage();p.setDefaultTimeout(25000);
  await p.goto(oldOrigin+'/');await p.getByLabel('Choisir une copie V15').setInputFiles({name:'fixture.factea',mimeType:'application/octet-stream',buffer:bytes});await p.getByLabel('Phrase secrète de la copie').fill(pass);await p.getByRole('button',{name:'Vérifier la copie V15',exact:true}).click();await p.getByRole('checkbox').check();await p.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();await p.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();await p.locator('[data-os-receivable]').waitFor();await p.getByRole('button',{name:'Créer un document',exact:false}).filter({hasText:'Créer un document'}).first().waitFor();await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
  await p.screenshot({path:join(out,view+'-BEFORE-home.png'),fullPage:true,animations:'disabled'});
  await p.goto(oldOrigin+'/secours.html');await p.getByRole('heading',{name:'Historique vérifié',exact:true}).waitFor();await p.screenshot({path:join(out,view+'-BEFORE-rescue.png'),fullPage:true,animations:'disabled'});await ctx.close();
 }
 execFileSync(process.execPath,['scripts/build-os17-qualification.mjs',next],{stdio:'inherit'});
 process.env.VITE_FACTEA_OS_QUAL_ORIGIN=origin;
 await build({mode:'os17-qualification',publicDir:false,logLevel:'error',build:{outDir:helper,emptyOutDir:true,lib:{entry:resolve('labs/os17-qualification/writer.ts'),formats:['es'],fileName:()=>'writer.js'},rollupOptions:{output:{manualChunks:undefined}}}});
 // Real local origin outage, independent of Playwright's engine-specific offline emulation.
 const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.map(h=>[h.key,h.value]));
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.gz':'application/gzip'};
 const httpServer=createServer(async(req,res)=>{try{
  if(unavailable){deniedRequests++;res.writeHead(503,{'Cache-Control':'no-store'});res.end('Qualification: origine indisponible');return}
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
  const u=new URL(req.url,origin),path=resolve(next,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
  if(!path.startsWith(next+sep)){res.writeHead(404);res.end();return}
  const data=await readFile(path);res.writeHead(200,{...headers,'Content-Type':mime[extname(path)]??'application/octet-stream','Content-Length':data.length,'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:data);
 }catch{res.writeHead(404);res.end()}});
 await new Promise((ok,bad)=>{httpServer.once('error',bad);httpServer.listen(4195,'127.0.0.1',ok)});newServer={httpServer};
 for(const [view,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
  const ctx=await browser.newContext({viewport,acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[];p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))external.push(r.url())});
  const route=async r=>{const path=new URL(r.request().url()).pathname.slice('/fixture-helper/'.length);try{if(!/^[a-zA-Z0-9_.-]+\.js$/.test(path))throw Error('bad helper');await r.fulfill({contentType:'text/javascript',body:await readFile(join(helper,path))})}catch{await r.abort()}};
  await p.route(origin+'/fixture-helper/**',route);
  await p.route(origin+'/seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic seed</title>'}));
  await p.goto(origin+'/seed');await p.evaluate(async({fixture,name})=>{const h=await import('/fixture-helper/writer.js');await h.initializeSimulationLab(name,fixture)},{fixture,name});await p.unroute(origin+'/seed');await p.unroute(origin+'/fixture-helper/**');
  const cap=async stage=>{const g=await p.evaluate(()=>({w:innerWidth,h:innerHeight,scroll:document.documentElement.scrollWidth}));assert.ok(g.scroll<=g.w+1,stage+' overflow');await p.screenshot({path:join(out,view+'-'+stage+'.png'),fullPage:true,animations:'disabled'});checks.push(stage)};
  const click=n=>p.getByRole('button',{name:n,exact:true}).click(),heading=n=>p.getByRole('heading',{name:n,exact:true}).waitFor();
  const download=async(action,filename)=>{const ev=p.waitForEvent('download');await action();const dl=await ev;assert.equal(dl.suggestedFilename(),filename);const target=join(out,view+'-'+filename);await dl.saveAs(target);const b=await readFile(target);await rm(target);return b};
  const version=()=>p.evaluate(async n=>(await indexedDB.databases()).find(x=>x.name===n)?.version,name);
  report.phase=view+'-migration';await p.goto(origin+'/');await heading('Sécuriser votre historique');assert.equal(await version(),16);await cap('AFTER-migration');
  await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const migration=await download(()=>click('Exporter la copie chiffrée'),'FACTEA-avant-DB17-V15.factea');assertCore(await decryptSimulationBackup(new Uint8Array(migration),pass),fixture);
  const select=async()=>{await p.getByLabel('Sélectionner la copie enregistrée').setInputFiles({name:'migration.factea',mimeType:'application/octet-stream',buffer:migration});assert.ok(await p.getByRole('button',{name:'Vérifier et migrer',exact:true}).isDisabled())};
  await select();await p.getByLabel('Phrase secrète de la copie').fill('wrong');await p.getByRole('checkbox').check();await click('Vérifier et migrer');await p.getByRole('alert').waitFor();assert.equal(await version(),16);checks.push('migration-wrong-password-refused');
  await select();await p.getByLabel('Phrase secrète de la copie').fill(pass);await p.getByRole('checkbox').check();await click('Vérifier et migrer');await heading('Mon espace de travail');await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));assert.equal(await version(),17);await cap('AFTER-home');
  report.phase=view+'-rescue';await p.goto(origin+'/secours.html');await heading('Historique vérifié');await cap('AFTER-rescue');await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);const copy=await download(()=>click('Exporter la copie de secours'),'FACTEA-secours-V16.factea'),decoded=await decryptOsBackup(new Uint8Array(copy),pass);assertCore(decoded.core,fixture);assert.equal(decoded.reminders.revision,0);checks.push('rescue-exact-v16');
  await p.goto(origin+'/');await heading('Mon espace de travail');await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});const manifest=JSON.parse(await readFile(join(next,'precache.json'),'utf8'));
  const count=await p.evaluate(async m=>{const c=await caches.open(m.cache);for(const f of m.manifest){const response=await c.match(f.url);if(!response)throw Error('Cache absent '+f.url);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==f.sha256)throw Error('Cache diff '+f.url)}return m.manifest.length},manifest);assert.equal(count,manifest.manifest.length);checks.push('precache-hashes');
  report.phase=view+'-origin-outage';const deniedBefore=deniedRequests;unavailable=true;
  try{
   assert.equal((await fetch(origin+'/index.html',{cache:'no-store'})).status,503,'origin must be unavailable');
   const probe=await p.evaluate(async()=>{const r=await fetch('/__os17_uncached_outage_probe__',{cache:'no-store'});return r.status});
   assert.equal(probe,503,'uncached browser request must fail');assert.ok(deniedRequests>=deniedBefore+2);checks.push('origin-503-confirmed');
   await p.reload();await heading('Mon espace de travail');await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));await cap('AFTER-offline-home');
   await p.goto(origin+'/secours.html');await heading('Historique vérifié');await cap('AFTER-offline-rescue');
   await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);
   const offlineCopy=await download(()=>click('Exporter la copie de secours'),'FACTEA-secours-V16.factea'),offlineWire=await decryptOsBackup(new Uint8Array(offlineCopy),pass);
   assertCore(offlineWire.core,decoded.core);assert.equal(recordSnapshot(offlineWire.reminders),recordSnapshot(decoded.reminders));assert.equal(await version(),17);checks.push('outage-rescue-copy-exact');
  }finally{unavailable=false}
  // Keep the proven Chromium network-disconnection emulation as an additional check.
  if(engine==='chromium'){
   report.phase=view+'-chromium-network-offline';await p.goto(origin+'/');await heading('Mon espace de travail');await ctx.setOffline(true);
   try{await p.reload();await heading('Mon espace de travail');await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));await p.goto(origin+'/secours.html');await heading('Historique vérifié');checks.push('chromium-network-offline-home-rescue')}finally{await ctx.setOffline(false)}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.views.push({view,checks,cacheCount:count,originDeniedRequests:deniedRequests-deniedBefore,errors,external});await ctx.close();report.phase=view+'-fresh-recovery';
  const fresh=await browser.newContext({viewport,acceptDownloads:true}),f=await fresh.newPage();await f.goto(origin+'/');await f.getByRole('heading',{name:'Récupérer votre historique',exact:true}).waitFor();await f.getByLabel('Choisir une copie V16').setInputFiles({name:'recovery.factea',mimeType:'application/octet-stream',buffer:copy});await f.getByLabel('Phrase secrète de la copie').fill(pass);await f.getByRole('button',{name:'Vérifier la copie V16',exact:true}).click();await f.getByRole('checkbox').check();await f.getByLabel('Phrase secrète de la copie').fill(pass);await f.getByRole('button',{name:'Récupérer et ouvrir FACTEA',exact:true}).click();await f.getByRole('heading',{name:'Mon espace de travail',exact:true}).waitFor();assert.equal(await f.evaluate(async n=>(await indexedDB.databases()).find(x=>x.name===n)?.version,name),17);checks.push('fresh-recovery-ui');await fresh.close();
 }
 report.phase='complete';report.status='PASS';
}catch(e){report.error=String(e);throw e}finally{await writeFile(join(out,'app-report.json'),JSON.stringify(report,null,2));console.log('OS04B4C2A '+JSON.stringify(report));if(browser)await browser.close();for(const s of [oldServer,newServer])if(s)await new Promise(ok=>s.httpServer.close(ok));await rm(dir,{recursive:true,force:true})}
