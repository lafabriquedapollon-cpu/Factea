import {encryptCompanyBackup,decryptCompanyBackup} from '../src/data/encryptedBackup.ts';
import {admitCompanyBackup,bindLegacyCompanyBackup} from '../src/data/companyBackup.ts';
import {emptyCompanyCatalog,applyCompanyCommand} from '../src/domain/osCompanyCatalog.ts';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
import {createServer} from 'node:http';
import {decryptSimulationBackup,encryptOsBackup,decryptOsBackup,encryptExtensionBackup,decryptExtensionBackup} from '../src/data/encryptedBackup.ts';
import {parseReminderRegistry} from '../src/domain/osReminderRegistry.ts';
import {parseArchiveBackup} from '../src/data/archiveBackup.ts';
import {upgradeV16ExtensionBackup} from '../src/data/extensionBackup.ts';
import {parseCustomRegistry} from '../src/domain/osCustomRegistry.ts';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),out=resolve(process.env.OS_EVIDENCE);
const origin='http://127.0.0.1:4193',name='facture-pwa-production-r9',pass='synthetic-production-release';
const dir=await mkdtemp(join(tmpdir(),'factea-os05-before-')),root=join(dir,'factea-os17-app-before');
await mkdir(out,{recursive:true});let browser,server,p,networkCut=false,blockedRequests=0;
const report={status:'FAIL',engine,phase:'build',checks:[],errors:[],external:[],visual:[]};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
try{
 const core=await decryptSimulationBackup(await readFile(process.env.OS_V15_MOBILE),pass);
 const archive=await parseArchiveBackup(core.archive),contact=archive.base.base.clients[0];assert.ok(contact&&contact.createdAt);
 const at=new Date().toISOString(),dueDate=at.slice(0,10),target={kind:'CONTACT',id:contact.id,createdAt:contact.createdAt};
 const reminders=parseReminderRegistry({version:1,revision:1,events:[{kind:'CREATE',id:'os06-bell-positive',target,dueDate,reason:'Rappel fictif de qualification',at}]});
 const v16={version:16,core,reminders},fixture=await encryptOsBackup(v16,pass);
 const upgraded=await upgradeV16ExtensionBackup(await decryptOsBackup(fixture,pass));assert.deepEqual(upgraded.core,await decryptOsBackup(fixture,pass));assert.equal(upgraded.custom.revision,0);
 const configuration={version:1,id:'synthetic',label:'Test',activity:'CRAFT',modules:[{module:'contacts',fields:[{id:'reference',label:'Référence',type:'TEXT'}]}]};
 const custom=parseCustomRegistry({version:1,revision:2,events:[{kind:'INSTALL',configuration,at},{kind:'VALUE',configurationId:'synthetic',fieldId:'reference',target,value:'SYNTHETIC',at}]});
 const v17={...upgraded,custom},encrypted=await encryptExtensionBackup(v17,pass);assert.deepEqual(await decryptExtensionBackup(encrypted,pass),v17);await assert.rejects(decryptOsBackup(encrypted,pass));await assert.rejects(decryptExtensionBackup(fixture,pass));report.checks.push('V16 exact upgrade, encrypted V17 nonempty roundtrip, reciprocal reader rejection');
 const companyA='11111111-1111-4111-8111-111111111111',companyB='22222222-2222-4222-8222-222222222222';
 const catalog=applyCompanyCommand(emptyCompanyCatalog(),0,{kind:'RESERVE',id:companyA,label:'Société fictive',origin:'LEGACY_DEVICE'},true,at);
 const bound=await bindLegacyCompanyBackup(v17,catalog,companyA,true),protectedCopy=await encryptCompanyBackup(bound,pass),authenticated=await decryptCompanyBackup(protectedCopy,pass);
 assert.deepEqual(authenticated,bound);assert.deepEqual((await admitCompanyBackup(authenticated,companyA)).core,v17);await assert.rejects(admitCompanyBackup(authenticated,companyB));await assert.rejects(decryptExtensionBackup(protectedCopy,pass));await assert.rejects(decryptCompanyBackup(encrypted,pass));await assert.rejects(bindLegacyCompanyBackup(authenticated,catalog,companyA,true));const tampered=new Uint8Array(protectedCopy);tampered[tampered.length-1]^=1;await assert.rejects(decryptCompanyBackup(tampered,pass));report.checks.push('V18 authenticated company binding, exact legacy adoption, wrong partition/format/tamper refused');

 execFileSync(process.execPath,['scripts/build-os17-release.mjs',root],{stdio:'inherit',env:{...process.env,VITE_FACTEA_OS_QUAL_ORIGIN:origin}});
 assert.ok(!(await readFile(join(root,'sw.js'),'utf8')).includes("addEventListener('push'"));
 const csp=JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.find(x=>x.key==='Content-Security-Policy').value;
 server=createServer(async(req,res)=>{if(networkCut){blockedRequests++;res.writeHead(503,{'Cache-Control':'no-store'});res.end('Qualification: network unavailable');return}try{const u=new URL(req.url,origin),path=resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!path.startsWith(root+sep))throw Error('path');const b=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':csp});res.end(b)}catch{res.writeHead(404);res.end()}});
 await new Promise(ok=>server.listen(4193,'127.0.0.1',ok));browser=await pw[engine].launch();
 const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
 ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))report.external.push('unexpected request')});
 await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 p=await ctx.newPage();p.setDefaultTimeout(60000);p.on('pageerror',e=>report.errors.push(String(e)));p.on('crash',()=>report.errors.push('crash'));
 const heading=n=>p.getByRole('heading',{name:n,exact:true}).waitFor(),button=n=>p.getByRole('button',{name:n,exact:true});
 const raw=async()=>p.evaluate(async name=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{const snap=await new Promise((ok,bad)=>{const stores=Array.from(db.objectStoreNames).sort(),tx=db.transaction(stores,'readonly'),rows={};tx.onabort=()=>bad(tx.error);tx.oncomplete=()=>ok({version:db.version,rows});for(const n of stores){const s=tx.objectStore(n),k=s.getAllKeys(),v=s.getAll();let pending=2;const finish=()=>{if(--pending===0)rows[n]=k.result.map((key,i)=>[key,v.result[i]])};k.onsuccess=finish;v.onsuccess=finish}});const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');const hashes={};for(const [n,rows] of Object.entries(snap.rows)){const clean=[];for(const [key,value] of rows){if(n==='pdfArchives'){const {bytes,...meta}=value;clean.push([key,{...meta,bytesSha:await sha(bytes)}])}else clean.push([key,value])}hashes[n]=await sha(new TextEncoder().encode(JSON.stringify(clean,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)))}return {version:snap.version,hashes,reminders:snap.rows.osReminders?.[0]?.[1]??null}}finally{db.close()}},name);

 const recover=async bytes=>{
  await p.goto(origin+'/');await heading('Récupérer votre historique');
  await p.getByLabel('Choisir une copie V16').setInputFiles({name:'fixture.factea',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
  const secret=p.getByLabel('Phrase secrète de la copie'),alert=p.locator('.os-admission [role="alert"]');
  await secret.fill(pass);await button('Vérifier la copie V16').click();
  const verified=p.getByText(/Copie V16 authentifiée :/);
  await verified.or(alert).first().waitFor();
  assert.equal(await alert.count(),0,await alert.allTextContents().then(x=>x.join(' / ')));
  await p.getByRole('checkbox').check();
  assert.equal(await secret.inputValue(),'','Verification must clear the secret');
  await secret.fill(pass);assert.equal(await secret.inputValue(),pass);
  await button('Récupérer et ouvrir FACTEA').click();
  const opened=p.getByRole('heading',{name:'Mon espace de travail',exact:true});
  await opened.or(alert).first().waitFor();
  assert.equal(await alert.count(),0,await alert.allTextContents().then(x=>x.join(' / ')));
  await opened.waitFor();await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'));
  await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated')
 };

 const cap=async label=>{for(const [view,width,height] of [['mobile',390,844],['desktop',1440,900]]){await p.setViewportSize({width,height});await p.screenshot({path:join(out,label+'-'+view+'.png'),fullPage:true,animations:'disabled'});const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(layout.scroll<=layout.width+1,'Horizontal overflow '+label+' '+view);report.visual.push({label,view,...layout})}await p.setViewportSize({width:390,height:844})};
 report.phase='before-db17';await recover(fixture);const before=await raw();assert.equal(before.version,17);
 report.phase='bell';const bell=p.locator('[data-os-bell][data-state="ready"]');await bell.waitFor();const n=Number(await bell.locator('[data-os-bell-count]').textContent());assert.ok(Number.isSafeInteger(n)&&n>=1);assert.equal(await bell.locator('.os-bell-badge').innerText(),n>99?'99+':String(n));report.checks.push('positive bell badge with synthetic due reminder');for(const [width,height] of [[320,844],[390,844],[1440,900]]){await p.setViewportSize({width,height});const g=await p.locator('.os-header').evaluate(e=>{const a=e.querySelector('[data-os-bell]').getBoundingClientRect(),b=e.querySelector('img').getBoundingClientRect(),c=e.querySelector('.os-switch-trigger').getBoundingClientRect();return {w:a.width,h:a.height,left:a.left,right:a.right,logo:b.left,switchRight:c.right,screen:innerWidth,scroll:document.documentElement.scrollWidth}});assert.ok(g.w>=44&&g.h>=44&&g.left>=0&&g.right<=g.logo&&g.switchRight<=g.screen&&g.scroll<=g.screen+1,JSON.stringify(g))}await p.setViewportSize({width:390,height:844});await cap('AFTER-bell-home');await ctx.setOffline(true);await bell.click();await heading('Agenda et rappels');await p.waitForFunction(()=>/^[0-9]+$/.test(document.querySelector('[data-os-agenda-urgent]')?.textContent??''));assert.equal(Number(await p.locator('[data-os-agenda-urgent]').innerText()),n);await cap('AFTER-bell-agenda');await button('Retour').click();await heading('Mon espace de travail');await bell.waitFor();assert.equal(Number(await bell.locator('[data-os-bell-count]').textContent()),n);await ctx.setOffline(false);assert.deepEqual(await raw(),before);report.checks.push('top-left 44px bell 320/390/1440, exact agenda urgent count, offline navigation and DB17 readonly');
 report.phase='before-assistant';await p.locator('[data-os-module="assistant"]').click();await heading('Assistant FACTEA');await cap('AFTER-assistant');
 await button('Encaissements ce mois').click();await p.locator('[data-assistant-finance]').waitFor();await cap('AFTER-finance');
 const oldAmount=await p.locator('[data-assistant-finance]').innerText();
 const cmd=p.getByLabel('Que souhaitez-vous faire ?');await cmd.fill('Synthèse ce mois');await button('Exécuter').click();await p.locator('[data-os-summary-period]').waitFor();await p.waitForFunction(()=>document.querySelectorAll('[data-os-metric]').length===6);assert.equal(await p.locator('[data-os-metric]').count(),6);assert.equal(await p.locator('[data-os-metric="RECEIPTS"] strong').innerText(),oldAmount);assert.equal(await button('Mois').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('.os05-periods button[aria-pressed=true]').count(),1);await cap('AFTER-summary');
 for(const period of ['Jour','Année','Mois']){await button(period).click();await p.locator('[data-os-summary-period]').waitFor();await p.waitForFunction(()=>document.querySelectorAll('[data-os-metric]').length===6);assert.equal(await p.locator('[data-os-metric]').count(),6)}
 await p.getByText('Préférences des alertes',{exact:true}).click();await p.getByLabel('Horizon des alertes').selectOption('30');await button('Enregistrer les préférences').click();await p.getByText('Préférences locales enregistrées.',{exact:true}).waitFor();await p.locator('[data-os-summary-period]').waitFor();await cap('AFTER-preferences');
 for(const [width,height] of [[390,844],[1280,900]]){await p.setViewportSize({width,height});const geometry=await p.locator('.os05-preferences label.os05-confirm').evaluateAll(labels=>labels.map(l=>{const a=l.querySelector('input').getBoundingClientRect(),b=l.querySelector('span').getBoundingClientRect();return {display:getComputedStyle(l).display,gap:b.left-a.right,dy:Math.abs((a.top+a.bottom-b.top-b.bottom)/2),height:b.height}}));assert.equal(geometry.length,3);assert.ok(geometry.every(g=>g.display==='grid'&&g.gap>=4&&g.dy<=Math.max(3,g.height/2)),JSON.stringify(geometry))}await p.setViewportSize({width:390,height:844});report.checks.push('checkbox alignment measured in both viewports');
 report.phase='offline-summary-refresh';
 // The old six metrics may still be present immediately after click: require a
 // fresh committed render, not a transient count from the previous snapshot.
 await ctx.setOffline(true);
 const oldMetrics=await p.locator('[data-os-metric]').elementHandles();
 assert.equal(oldMetrics.length,6);
 const oldValues=await p.locator('[data-os-metric]').evaluateAll(rows=>rows.map(e=>({id:e.dataset.osMetric,text:e.textContent})));
 await button('Actualiser la synthèse').click();
 await p.waitForFunction(previous=>previous.every(e=>!e.isConnected)&&document.querySelectorAll('[data-os-metric]').length===6,oldMetrics);
 const refreshed=await p.locator('[data-os-metric]').evaluateAll(rows=>rows.map(e=>({id:e.dataset.osMetric,text:e.textContent})));
 assert.equal(refreshed.length,6);assert.deepEqual(refreshed,oldValues,'Offline refresh must preserve exact metric values');
 for(const handle of oldMetrics)await handle.dispose();
 await ctx.setOffline(false);report.phase='before-assistant';
 await p.reload();await heading('Mon espace de travail');await p.locator('[data-os-module="assistant"]').click();await heading('Assistant FACTEA');await p.getByText('Préférences des alertes',{exact:true}).click();assert.equal(await p.getByLabel('Horizon des alertes').inputValue(),'30');
 await button('Mois').click();await p.locator('[data-os-summary-period]').waitFor();await button('Ouvrir les échéances').first().click();await heading('Agenda financier');assert.deepEqual(await raw(),before);report.checks.push('guided finance navigation read-only');
 report.checks.push('six metrics, three periods, legacy finance equivalence, local preferences persistence, offline refresh');
 assert.deepEqual(await raw(),before);assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 report.checks.push('DB17 exact','assistant and existing finance shortcut','both viewport layouts','no external requests or page errors');report.phase='old-runtime-db18-refusal';await p.evaluate(async name=>{await new Promise((ok,bad)=>{const r=indexedDB.open(name,18);r.onblocked=()=>bad(Error('old DB connection blocked'));r.onerror=()=>bad(r.error);r.onupgradeneeded=()=>r.result.createObjectStore('osCustomFields').add({version:1,revision:0,events:[]},'registry-v1');r.onsuccess=()=>{r.result.close();ok()}})},name);const future=await raw();assert.equal(future.version,18);networkCut=true;await p.reload({waitUntil:'domcontentloaded'});await heading('Vérifier votre historique');assert.ok(await p.evaluate(()=>navigator.serviceWorker.controller?.state==='activated'),'Cached DB17 SW must control page');assert.equal(await p.getByRole('heading',{name:'Mon espace de travail',exact:true}).count(),0);assert.deepEqual(await raw(),future);report.networkCut={blockedRequests,successfulServerResponses:0};networkCut=false;report.checks.push('actual DB17 app and cached SW refuse synthetic DB18 without writes, origin server unavailable');report.phase='complete';report.status='PASS';await ctx.close();
}catch(e){report.error=String(e);if(p)try{report.diagnostic=await p.evaluate(()=>({headings:[...document.querySelectorAll('h1,h2')].map(e=>e.textContent),alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent),urgent:document.querySelector('[data-os-agenda-urgent]')?.textContent??null,bellCount:document.querySelector('[data-os-bell-count]')?.textContent??null}));await p.screenshot({path:join(out,'failure.png'),fullPage:true})}catch{}throw e}
finally{await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log('OS06A_AFTER '+JSON.stringify(report));await browser?.close();if(server)await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true})}
