import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
import {createServer} from 'node:http';
import {EventEmitter} from 'node:events';
import {decryptSimulationBackup,encryptOsBackup,decryptOsBackup} from '../src/data/encryptedBackup.ts';
import {emptyReminderRegistry} from '../src/domain/osReminderRegistry.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';
import {archiveWireContent,archiveContentMismatchSections} from '../src/data/archiveBackup.ts';
import {createHash} from 'node:crypto';
import {service,initial,b64,digestToken,ORIGIN} from '../backend/push/service.mjs';
const engine=process.argv[2],pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),out=resolve(process.env.OS_EVIDENCE);
const origin='http://127.0.0.1:4193',host='https://factea-push-lab.invalid-test.workers.dev',endpoint='https://web.push.apple.com/FACTEA_BROWSER_LAB_ONLY',name='facture-pwa-production-r9',pass='synthetic-production-release';
const baseline=resolve('.os-push-before'),baselineSha='ae6a7a84df851805e5c5df9788a5960e668aee46';
assert.equal(execFileSync('git',['-C',baseline,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),baselineSha);
const dir=await mkdtemp(join(tmpdir(),'factea-os04h-browser-')),old=join(dir,'factea-os17-app-before'),next=join(dir,'factea-os17-app-after');
await mkdir(out,{recursive:true});let browser,server,root=old,p,offline=false,requests=0,mutations=[],remote=initial(),alarm=null,clock=Date.now();
const invite=b64(crypto.getRandomValues(new Uint8Array(32))),keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),pub=b64(await crypto.subtle.exportKey('raw',keys.publicKey));
let tail=Promise.resolve();const store={atomic(fn){const p=tail.then(()=>{const x=fn(structuredClone(remote));remote=structuredClone(x.state);alarm=x.alarm;return x.result});tail=p.catch(()=>{});return p}};
const api=service({store,inviteHash:await digestToken(invite),clock:()=>clock,send:async()=>{throw Error('External transport forbidden')}});
const report={status:'FAIL',engine,phase:'build',checks:[],errors:[],external:[],visual:[],mutationMethods:[]};
const settled=new EventEmitter(),pending=new Set(),traffic=[];
const remoteSnapshot=()=>({active:!!remote.endpoint,days:[...(remote.plan.schedule?.days??[])],revision:remote.plan.revision,alarm,mutations:[...mutations]});
function observeRemote(predicate,label){
 return new Promise((resolve,reject)=>{
  let timer;const clean=()=>{clearTimeout(timer);settled.off('change',check)};
  const check=()=>{const s=remoteSnapshot();if(predicate(s)){clean();resolve(s)}};
  timer=setTimeout(()=>{clean();reject(Error('Remote confirmation timeout '+label+' '+JSON.stringify({snapshot:remoteSnapshot(),traffic:traffic.slice(-12)})))},60000);
  settled.on('change',check);check();
 });
}
async function cutConnection(days,active){
 offline=true; // block all new ingress before draining accepted requests
 await Promise.all([...pending]);await tail;
 const s=remoteSnapshot();assert.equal(s.active,active);assert.deepEqual(s.days,days);
 return s;
}
const check=(label)=>{report.checks.push(label);console.log('OS04H_BROWSER_PHASE '+label)};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
const civil=(offset)=>{const d=new Date(Date.now()+offset*86400000);const a=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return a.year+'-'+a.month+'-'+a.day};
const first=civil(7),second=civil(9),third=civil(11);
try{
 const core=await decryptSimulationBackup(await readFile(process.env.OS_V15_MOBILE),pass);
 const fixture=await encryptOsBackup({version:16,core,reminders:emptyReminderRegistry()},pass);
 await symlink(resolve('node_modules'),join(baseline,'node_modules'),'dir');
 const env={...process.env,VITE_FACTEA_OS_QUAL_ORIGIN:origin,VITE_FACTEA_PUSH_ENABLED:'0'};
 execFileSync(process.execPath,['scripts/build-os17-release.mjs',old],{cwd:baseline,stdio:'inherit',env});
 execFileSync(process.execPath,['scripts/build-os17-release.mjs',next],{stdio:'inherit',env:{...env,VITE_FACTEA_PUSH_ENABLED:'1',VITE_FACTEA_PUSH_LAB:'1',VITE_FACTEA_PUSH_ORIGIN:host,VITE_FACTEA_PUSH_PUBLIC_KEY:pub}});
 assert.ok(!(await readFile(join(old,'sw.js'),'utf8')).includes("addEventListener('push'"));
 assert.ok((await readFile(join(next,'sw.js'),'utf8')).includes("addEventListener('push'"));
 const csp=JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.find(x=>x.key==='Content-Security-Policy').value.replace("connect-src 'self' blob:","connect-src 'self' blob: "+host);
 server=createServer(async(req,res)=>{try{const u=new URL(req.url,origin),path=resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!path.startsWith(root+sep))throw Error('path');const b=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':csp});res.end(b)}catch{res.writeHead(404);res.end()}});
 await new Promise(ok=>server.listen(4193,'127.0.0.1',ok));browser=await pw[engine].launch();
 const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
 ctx.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))report.external.push('unexpected request')});
 await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await ctx.exposeBinding('__labFetchPush',async(_source,input)=>{
  requests++;assert.equal(input.url,host+'/v1/pilot');assert.equal(input.redirect,'error');assert.equal(input.credentials,'omit');assert.equal(input.referrerPolicy,'no-referrer');
  if(offline){traffic.push({method:input.method,outcome:'offline'});return {offline:true}};
  const body=input.body===undefined?undefined:JSON.parse(input.body);
  if(body){const expected=input.method==='POST'?'endpoint,invite,schedule':input.method==='PATCH'?'endpoint,expected,schedule':input.method==='PUT'?'expected,schedule':'expected';assert.equal(Object.keys(body).sort().join(','),expected);if(body.schedule)assert.equal(Object.keys(body.schedule).sort().join(','),'days,localTime,timezone,version');if(body.endpoint)assert.equal(body.endpoint,endpoint)}
  // Synthetic server clock advances 1.1 s per request; write rate limiter has independent unit coverage.
  clock+=1100;
  const task=(async()=>{
   const r=await api.fetch(new Request(input.url,{method:input.method,headers:{...input.headers,Origin:ORIGIN},body:input.body}));
   const response=await r.text();
   if(input.method!=='GET'&&r.ok)mutations.push(input.method);
   traffic.push({method:input.method,status:r.status,revision:remote.plan.revision,days:[...(remote.plan.schedule?.days??[])]});
   return {status:r.status,body:response};
  })();
  pending.add(task);
  try{return await task}finally{pending.delete(task);settled.emit('change')}
 });

 await ctx.addInitScript(({host,endpoint,origin})=>{
  if(location.origin!==origin)return;
  const nativeFetch=window.fetch.bind(window);
  window.fetch=(input,init)=>{
   const url=typeof input==='string'?new URL(input,location.href).href:input instanceof URL?input.href:input.url;
   if(url===host+'/v1/pilot')return window.__labFetchPush({url,method:init?.method,headers:init?.headers,body:init?.body,redirect:init?.redirect,credentials:init?.credentials,referrerPolicy:init?.referrerPolicy}).then(r=>{if(r.offline)throw Error('Synthetic offline');return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/json'}})});
   if(new URL(url).origin!==location.origin)throw Error('Unexpected external fetch');
   return nativeFetch(input,init);
  };
  const mockKey='__os04h_lab_sub',permissionKey='__os04h_lab_permission';
  window.__labSubscribeCount=0;
  if(!window.Notification)Object.defineProperty(window,'Notification',{configurable:true,value:class{}});
  Object.defineProperty(window.Notification,'permission',{configurable:true,get:()=>localStorage.getItem(permissionKey)||'default'});
  const current=()=>{const raw=localStorage.getItem(mockKey);return raw?{endpoint,options:{applicationServerKey:Uint8Array.from(JSON.parse(raw)).buffer},unsubscribe:async()=>{localStorage.removeItem(mockKey);return true}}:null};
  const manager={getSubscription:async()=>current(),subscribe:async options=>{
   window.__labSubscribeCount++;if(options.userVisibleOnly!==true)throw Error('userVisibleOnly required');
   localStorage.setItem(permissionKey,'granted');localStorage.setItem(mockKey,JSON.stringify([...new Uint8Array(options.applicationServerKey)]));return current();
  }};
  if(!window.PushManager)Object.defineProperty(window,'PushManager',{configurable:true,value:class{}});
  Object.defineProperty(ServiceWorkerRegistration.prototype,'pushManager',{configurable:true,get:()=>manager});
 },{host,endpoint,origin});
 p=await ctx.newPage();p.setDefaultTimeout(60000);p.on('pageerror',e=>report.errors.push(String(e)));p.on('crash',()=>report.errors.push('crash'));
 const heading=n=>p.getByRole('heading',{name:n,exact:true}).waitFor(),button=n=>p.getByRole('button',{name:n,exact:true});
 const home=async()=>{await p.goto(origin+'/');await heading('Mon espace de travail');await p.waitForFunction(()=>!document.body.textContent.includes('Chargement de votre espace'))};
 const agenda=async()=>{await home();await button('Ouvrir Agenda et rappels').click();await heading('Agenda et rappels');await p.locator('.os-agenda-list').waitFor()};
 const panel=()=>p.getByRole('region',{name:'Notifications iPhone'});
 const state=async s=>{await panel().locator('[data-push-state="'+s+'"]').waitFor()};
 const cap=async label=>{for(const [view,width,height] of [['mobile',390,844],['desktop',1280,900]]){await p.setViewportSize({width,height});await p.screenshot({path:join(out,label+'-'+view+'.png'),fullPage:true,animations:'disabled'});const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(layout.scroll<=layout.width+1,'Horizontal overflow '+label+' '+view);const consent=await p.locator('.os-push-consent').evaluateAll(nodes=>nodes.map(n=>{const a=n.querySelector('input').getBoundingClientRect(),b=n.querySelector('span').getBoundingClientRect(),c=n.getBoundingClientRect();return {boxWidth:a.width,boxHeight:a.height,gap:b.left-a.right,topDelta:Math.abs(a.top-b.top),hitHeight:c.height}}));for(const x of consent){assert.ok(x.boxWidth>=24&&x.boxHeight>=24&&x.gap>=8&&x.gap<=12&&x.topDelta<=4&&x.hitHeight>=44,'Consent alignment '+JSON.stringify(x))}report.visual.push({label,view,...layout,consent})}await p.setViewportSize({width:390,height:844})};
 const waitRemote=(days,active=true,methods)=>observeRemote(s=>s.active===active&&JSON.stringify(s.days)===JSON.stringify(days)&&(!methods||JSON.stringify(s.mutations)===JSON.stringify(methods)),JSON.stringify({days,active,methods}));
 const raw=async()=>p.evaluate(async name=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{const snap=await new Promise((ok,bad)=>{const stores=Array.from(db.objectStoreNames).sort(),tx=db.transaction(stores,'readonly'),rows={};tx.onabort=()=>bad(tx.error);tx.oncomplete=()=>ok({version:db.version,rows});for(const n of stores){const s=tx.objectStore(n),k=s.getAllKeys(),v=s.getAll();let pending=2;const finish=()=>{if(--pending===0)rows[n]=k.result.map((key,i)=>[key,v.result[i]])};k.onsuccess=finish;v.onsuccess=finish}});const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');const hashes={};for(const [n,rows] of Object.entries(snap.rows)){const clean=[];for(const [key,value] of rows){if(n==='pdfArchives'){const {bytes,...meta}=value;clean.push([key,{...meta,bytesSha:await sha(bytes)}])}else clean.push([key,value])}hashes[n]=await sha(new TextEncoder().encode(JSON.stringify(clean,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)))}return {version:snap.version,hashes,reminders:snap.rows.osReminders?.[0]?.[1]??null}}finally{db.close()}},name);
 const contact=async()=>{await home();await p.locator('[data-os-module="contacts"]').click();await p.locator('.memory-open').first().click();await heading('Fiche client');return p.getByRole('region',{name:'Rappels contextuels'})};
 const create=async(region,date,reason)=>{await region.getByRole('button',{name:'+ Ajouter un rappel',exact:true}).click();await region.getByLabel('Délai',{exact:true}).selectOption('DATE');await region.getByLabel('Date personnalisée').fill(date);await region.getByLabel('Motif (facultatif)').fill(reason);await region.getByRole('button',{name:'Créer le rappel',exact:true}).click();await region.getByRole('status').filter({hasText:'Rappel créé.'}).waitFor()};
 const download=async(label,filename)=>{const e=p.waitForEvent('download');await button(label).click();const dl=await e;assert.equal(dl.suggestedFilename(),filename);const path=join(dir,filename);await dl.saveAs(path);return readFile(path)};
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
 report.phase='before-db17';await recover(fixture);
 let region=await contact();await create(region,first,'MOTIF PRIVE SYNTHETIQUE');await agenda();assert.equal(await panel().count(),0);assert.equal(requests,0);
 const before=await raw();assert.equal(before.version,17);assert.equal(before.reminders.revision,1);await cap('BEFORE-agenda');check('exact-production-before-db17');
 report.phase='upgrade';root=next;
 await p.evaluate(async()=>{const sw=navigator.serviceWorker,prev=sw.controller,reg=await sw.getRegistration();if(!reg||!prev)throw Error('SW missing');await reg.update();await new Promise((ok,bad)=>{const start=Date.now();const change=()=>{if(sw.controller&&sw.controller!==prev&&sw.controller.state==='activated'){ok();return}if(Date.now()-start>60000){bad(Error('SW update not observed'));return}setTimeout(change,100)};change()})});
 await agenda();await state('OFF');assert.deepEqual(await raw(),before);assert.equal(requests,0);
 assert.equal(await p.evaluate(()=>window.__labSubscribeCount),0);assert.ok(await panel().getByRole('button',{name:'Activer les notifications'}).isDisabled());await cap('AFTER-agenda-off');check('upgrade-db17-exact-no-consent-no-traffic');
 report.phase='activation';
 await panel().getByLabel('Invitation pilote',{exact:true}).fill(invite);await panel().getByRole('checkbox').check();
 await p.waitForFunction(()=>!document.querySelector('.os-push-panel button.primary')?.disabled&&!!document.querySelector('.os-push-panel button.primary'));
 await panel().getByRole('button',{name:'Activer les notifications',exact:true}).click();await state('ON');await waitRemote([first],true,['POST']);assert.equal(await p.evaluate(()=>window.__labSubscribeCount),1);
 assert.equal(remote.plan.schedule.days.length,1);assert.deepEqual(await raw(),before);assert.equal(mutations.filter(x=>x==='POST').length,1);await cap('AFTER-agenda-on');check('explicit-opt-in-minimal-wire-unchanged-db17');
 report.phase='reschedule-cancel';region=await contact();let row=region.locator('article').filter({hasText:'MOTIF PRIVE SYNTHETIQUE'});
 await row.getByRole('button',{name:'Reporter',exact:true}).click();await region.getByLabel('Délai',{exact:true}).selectOption('DATE');await region.getByLabel('Date personnalisée').fill(second);await region.getByRole('button',{name:'Confirmer le report'}).click();await region.getByRole('status').filter({hasText:'Rappel reporté.'}).waitFor();await waitRemote([second],true,['POST','PUT']);
 p.once('dialog',d=>d.accept());await row.getByRole('button',{name:'Annuler',exact:true}).click();await region.getByRole('status').filter({hasText:'Rappel annulé.'}).waitFor();await waitRemote([],true,['POST','PUT','PUT']);check('report-cancel-auto-sync-from-contact');
 report.phase='offline';const beforeOffline=await cutConnection([],true);const deniedBefore=traffic.filter(x=>x.outcome==='offline').length;await create(region,third,'HORS LIGNE SYNTHETIQUE');await agenda();await state('PENDING');assert.ok(traffic.filter(x=>x.outcome==='offline').length>deniedBefore,'No blocked offline request observed');assert.deepEqual(remoteSnapshot(),beforeOffline,'Remote mutated during offline reminder write');await cap('AFTER-agenda-pending');
 offline=false;await p.evaluate(()=>window.dispatchEvent(new Event('online')));await state('ON');await waitRemote([third],true,['POST','PUT','PUT','PUT']);check('offline-local-write-and-reconnect-sync');
 report.phase='revoke-reactivate';const beforeRevoke=await cutConnection([third],true);await panel().getByRole('button',{name:'Désactiver les notifications',exact:true}).click();await state('PENDING');assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('factea-os04h-pilot-capability-v1')).intent),'OFF');
 assert.deepEqual(remoteSnapshot(),beforeRevoke,'Remote mutated during offline revocation');offline=false;await p.evaluate(()=>window.dispatchEvent(new Event('online')));await state('OFF');await waitRemote([],false,['POST','PUT','PUT','PUT','DELETE']);assert.equal(alarm,null);
 await panel().getByRole('checkbox').check();await panel().getByRole('button',{name:'Activer les notifications',exact:true}).click();await state('ON');await waitRemote([third],true,['POST','PUT','PUT','PUT','DELETE','PATCH']);assert.equal(mutations.filter(x=>x==='PATCH').length,1);check('offline-revoke-then-explicit-reactivation');
 report.phase='deep-link';await p.goto(origin+'/?factea=agenda');await heading('Agenda et rappels');await state('ON');assert.equal(new URL(p.url()).search,'');check('notification-fixed-agenda-deep-link');
 report.phase='v16';const after=await raw();assert.equal(after.version,17);assert.equal(after.reminders.revision,4);
 for(const k of Object.keys(before.hashes).filter(k=>k!=='osReminders'))assert.equal(after.hashes[k],before.hashes[k],k);
 await p.goto(origin+'/secours.html');await heading('Historique vérifié');await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);
 const exported=await download('Exporter la copie de secours','FACTEA-secours-V16.factea'),wire=await decryptOsBackup(exported,pass);
 const hash=value=>createHash('sha256').update(value).digest('hex');
 assert.equal(hash(recordSnapshot(wire.reminders)),hash(recordSnapshot(after.reminders)),'V16 reminders differ');
 assert.equal(wire.core.version,core.version,'V15 core format differs');assert.equal(wire.core.archive.version,core.archive.version,'V14 archive format differs');
 const actualArchive=archiveWireContent(wire.core.archive),expectedArchive=archiveWireContent(core.archive);
 assert.equal(hash(actualArchive),hash(expectedArchive),'Archive content differs: '+(actualArchive===expectedArchive?'none':archiveContentMismatchSections(actualArchive,expectedArchive).join(', ')));
 assert.equal(hash(recordSnapshot(wire.core.simulations)),hash(recordSnapshot(core.simulations)),'Simulation content differs');
 assert.ok(Number.isFinite(Date.parse(wire.core.archive.base.base.exportedAt)),'Export timestamp invalid');
 assert.deepEqual(await raw(),after);check('v16-rescue-exact-business-and-reminders-no-push-secret');
 report.phase='restore';await home();await p.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}).click();await heading('Réglages');await p.locator('summary').filter({hasText:'Sauvegardes et restauration'}).click();await heading('Sauvegarde locale');
 await p.getByLabel('Choisir une sauvegarde V16').setInputFiles({name:'restore.factea',mimeType:'application/octet-stream',buffer:exported});await p.getByLabel('Phrase secrète de la copie').fill(pass);await button('Déchiffrer et vérifier').click();await p.getByText('Copie V16 à confirmer',{exact:true}).waitFor();
 await p.getByLabel('Nouvelle phrase secrète',{exact:true}).fill(pass);await p.getByLabel('Confirmer la phrase secrète',{exact:true}).fill(pass);await download('Créer la sauvegarde chiffrée V16','FACTEA-V16.factea');
 await p.getByRole('checkbox',{name:'Je confirme après avoir conservé une copie.'}).check();await p.getByLabel('Phrase secrète de la copie').fill(pass);await button('Restaurer la sauvegarde V16').click();await p.getByText('Sauvegarde restaurée',{exact:true}).waitFor();
 await waitRemote([],false,['POST','PUT','PUT','PUT','DELETE','PATCH','DELETE']);await agenda();await state('OFF');assert.deepEqual(await raw(),after);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('factea-os04h-pilot-capability-v1')).intent),'OFF');check('restore-v16-revokes-push-no-business-mutation');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.mutationMethods=mutations;report.phase='complete';report.status='PASS';await ctx.close();
}catch(e){report.error=String(e);if(p)try{report.diagnostic=await p.evaluate(()=>({headings:[...document.querySelectorAll('h1,h2')].map(e=>e.textContent),pushState:document.querySelector('[data-push-state]')?.getAttribute('data-push-state'),alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent)}));await p.screenshot({path:join(out,'failure.png'),fullPage:true,timeout:5000})}catch{}throw e}finally{report.mutationMethods=mutations;report.requests=requests;report.traffic=traffic;await writeFile(join(out,'push-browser-report.json'),JSON.stringify(report,null,2));console.log('OS04H_BROWSER '+JSON.stringify(report));if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));await rm(dir,{recursive:true,force:true})}
