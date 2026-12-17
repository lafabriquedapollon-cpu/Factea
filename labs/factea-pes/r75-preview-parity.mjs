import assert from 'node:assert/strict';
import {createServer as http} from 'node:http';
import {createServer as https} from 'node:https';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,sep,extname,join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
const {chromium}=createRequire(process.env.PW_PACKAGE)('playwright');
const [baselineRoot,candidateRoot,key,cert,out]=process.argv.slice(2);
assert.ok(baselineRoot&&candidateRoot&&key&&cert&&out);
await mkdir(out,{recursive:true});
const pin='https://factea-osqa-pes-r75-c8986482.vercel.app',host=new URL(pin).hostname,wrong='https://factea-r75-refused.invalid',wrongHost=new URL(wrong).hostname,base='http://127.0.0.1:4193';
const db74='facture-pwa-production-r9',db75='factea-docu-lab-u3c-sc16-os04-pes-r75-iphone';
const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.map(x=>[x.key,x.value]));
const mimes={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm'};
let denied=false,deniedCount=0;
function handler(root){return async(q,s)=>{if(denied){deniedCount++;q.socket.destroy();return;}try{assert.ok(['GET','HEAD'].includes(q.method));const url=new URL(q.url,'https://local.invalid'),file=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));assert.ok(file.startsWith(resolve(root)+sep));const bytes=await readFile(file);s.writeHead(200,{...headers,'Content-Type':mimes[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});s.end(q.method==='HEAD'?undefined:bytes);}catch{s.writeHead(404);s.end();}};}
const a=http(handler(baselineRoot)),b=https({key:await readFile(key),cert:await readFile(cert)},handler(candidateRoot));
a.listen(4193,'127.0.0.1');await once(a,'listening');b.listen(0,'127.0.0.1');await once(b,'listening');
const port=b.address().port;
const browser=await chromium.launch({args:['--ignore-certificate-errors','--no-proxy-server','--host-resolver-rules=MAP '+host+' 127.0.0.1:'+port+',MAP '+wrongHost+' 127.0.0.1:'+port]});
const hash=v=>createHash('sha256').update(v).digest('hex');
const report={scope:'diagnostic parity only, not physical iPhone PASS',browser:browser.version(),results:[]};
async function run(kind,width,height){
 const candidate=kind==='R75',origin=candidate?pin:base,name=candidate?db75:db74,root=candidate?candidateRoot:baselineRoot;
 const c=await browser.newContext({viewport:{width,height},ignoreHTTPSErrors:true});
 const external=[],errors=[];c.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await c.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(30000);
 const btn=n=>p.getByRole('button',{name:n,exact:true}),home=p.getByRole('heading',{name:'Mon espace de travail',exact:true}),fill=(n,v)=>p.getByLabel(n,{exact:true}).fill(v);
 const snapshot=()=>p.evaluate(async dbName=>{const d=await new Promise((ok,bad)=>{const q=indexedDB.open(dbName);q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error)});try{return await new Promise((ok,bad)=>{const names=Array.from(d.objectStoreNames).sort(),t=d.transaction(names,'readonly'),r={};for(const n of names){const s=t.objectStore(n).getAll();s.onsuccess=()=>{r[n]=s.result}}t.oncomplete=()=>ok(r);t.onerror=()=>bad(t.error)})}finally{d.close()}},name);
 try{
  await p.goto(origin+'/');
  if(!candidate){await p.locator('input[type=file]').first().setInputFiles(join(candidateRoot,'pes-fixture.factea'));await fill('Phrase secrète de la copie','PES donnees fictives seulement');await btn('Vérifier la copie V16').click();await p.getByText(/Copie V16 authentifiée :/).waitFor();await p.getByRole('checkbox').check();await fill('Phrase secrète de la copie','PES donnees fictives seulement');await btn('Récupérer et ouvrir FACTEA').click();}
  const alert=candidate?p.locator('#root').getByText(/^Error:/):p.locator('.os-admission [role=alert]');await home.or(alert).first().waitFor();if(await alert.isVisible())throw Error('ADMISSION: '+await alert.innerText());await home.waitFor();await p.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');await p.reload();await home.waitFor();
  assert.equal(await p.evaluate(()=>navigator.serviceWorker.controller?.state),'activated');
  const manifest=JSON.parse(await readFile(join(root,'precache.json'),'utf8'));
  const count=await p.evaluate(async m=>{const c=await caches.open(m.cache);for(const f of m.manifest){const r=await c.match(f.url);if(!r)throw Error('Missing '+f.url);const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');if(h!==f.sha256)throw Error('Bad '+f.url)}return m.manifest.length},manifest);assert.equal(count,manifest.manifest.length);
  const before=await snapshot();assert.equal(before.documents.length,0);
  assert.deepEqual((await p.evaluate(()=>indexedDB.databases())).map(x=>x.name),[name]);
  await c.setOffline(true);denied=true;
  await p.locator('.os-quick').getByRole('button',{name:'+ Créer',exact:true}).click();await p.getByRole('dialog',{name:'Créer dans FACTEA',exact:true}).getByRole('button',{name:'Facture',exact:true}).click();
  for(const [n,v] of [['Client','CLIENT FICTIF PES'],['Objet','Vente fictive 20 unités'],['Désignation 1','Article A fictif'],['Quantité','20'],['Prix HT','150']])await fill(n,v);
  if(candidate)assert.equal(await btn('Finaliser').count(),0);
  await btn('Enregistrer').click();await p.getByText('Brouillon enregistré',{exact:true}).waitFor();
  const initial=await snapshot();assert.equal(initial.documents.length,1);const id=initial.documents[0].id;
  await fill('Objet','Vente fictive modifiée hors ligne');await btn('Enregistrer').click();await p.getByText('Brouillon enregistré',{exact:true}).waitFor();
  const edited=await snapshot();assert.equal(edited.documents.length,1);const doc=edited.documents[0];assert.equal(doc.id,id);assert.equal(doc.status,'DRAFT');assert.equal(doc.number,'');assert.deepEqual(doc.payments,[]);
  for(const n of Object.keys(before))if(n!=='documents')assert.deepEqual(edited[n],before[n],n);
  const shot=join(out,kind+'-'+width+'-editor.png');await p.screenshot({path:shot,fullPage:true,animations:'disabled'});
  await p.reload({waitUntil:'domcontentloaded'});await home.waitFor();
  await p.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Documents',exact:true}).click();
  await p.getByRole('heading',{name:'Historique',exact:true}).waitFor();
  await fill('Rechercher un document','CLIENT FICTIF PES');const row=p.locator('.history-row').filter({hasText:'CLIENT FICTIF PES'});await row.waitFor();assert.equal(await row.count(),1);await row.click();
  assert.equal(await p.getByRole('textbox',{name:'Objet',exact:true}).innerText(),'Vente fictive modifiée hors ligne');
  const total=(await p.locator('.sticky-total').innerText()).replace(/\s+/g,' ');assert.match(total,/3 600,00/);assert.deepEqual(await snapshot(),edited);
  denied=false;await c.setOffline(false);await p.reload();await home.waitFor();assert.deepEqual(await snapshot(),edited);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  const result={kind,width,height,cacheFiles:count,cache:manifest.cache,manifestSha256:hash(await readFile(join(root,'precache.json'))),screenshot:hash(await readFile(shot)),observed:{status:doc.status,number:doc.number,client:doc.client,object:doc.object,quantity:doc.lines[0].quantity,unitPrice:doc.lines[0].unitPriceHT,vat:doc.lines[0].vatRate,total,otherStoresUnchanged:true,noDuplicate:true,offlineReload:true,external:0}};
  report.results.push(result);console.log(JSON.stringify(result));return result.observed;
 }catch(e){console.log(JSON.stringify({kind,width,height,body:await p.locator('body').innerText().catch(()=>''),errors,external}));await p.screenshot({path:join(out,kind+'-'+width+'-error.png')}).catch(()=>{});throw e;}finally{denied=false;await c.setOffline(false);await c.close()}
}
try{
 for(const [w,h] of [[390,844],[430,932]]){const before=await run('R74',w,h),after=await run('R75',w,h);assert.deepEqual(after,before);}
 const c=await browser.newContext({ignoreHTTPSErrors:true});const p=await c.newPage();
 await p.goto(wrong+'/');await p.getByText(/Origine FACTEA R75 non autorisée/).waitFor();assert.deepEqual(await p.evaluate(()=>indexedDB.databases()),[]);assert.equal(await p.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length),0);await c.close();
 report.wrongOrigin='REFUSED_NO_DB_NO_WORKER';await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log('R75_PARITY_OK');
}finally{await browser.close();a.closeAllConnections();b.closeAllConnections();a.close();b.close()}
