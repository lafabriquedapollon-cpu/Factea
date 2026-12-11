import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,writeFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {decryptSimulationBackup,encryptDocumentVersionBackup,encryptArchiveBackup} from '../src/data/encryptedBackup.ts';
import {parseDocumentVersionInitializationBackup} from '../src/data/documentVersionBackup.ts';
import {archiveBackupWire,archiveWireContent} from '../src/data/archiveBackup.ts';
import {parseBackup,attachInvoiceRevisions,revisionBackupWire} from '../src/data/backup.ts';
import {recordSnapshot} from '../src/data/reviewedRecord.ts';

const engine=process.argv[2],origin='http://127.0.0.1:4193',root=resolve(process.env.OS_NEW_BUILD),out=resolve(process.env.OS_EVIDENCE,'legacy-recovery'),pass='synthetic-production-release',name='facture-pwa-production-r9';
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright');
const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers[0].headers.map(h=>[h.key,h.value]));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'};
await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,origin),p=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+sep)||!(await stat(p)).isFile())throw Error('PATH');const b=await readFile(p);res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream','Cache-Control':'no-store'});res.end(b)}catch{res.writeHead(404);res.end()}});
await new Promise(ok=>server.listen(4193,'127.0.0.1',ok));
const browser=await pw[engine].launch(),report={engine,cases:[]};
const same=(a,b)=>assert.equal(recordSnapshot(a),recordSnapshot(b));
const list=p=>p.evaluate(()=>indexedDB.databases());
const dbVersion=async p=>(await list(p)).find(x=>x.name===name)?.version;
const raw=page=>page.evaluate(async name=>{const d=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{const ns=Array.from(d.objectStoreNames).sort();return await new Promise((ok,bad)=>{const t=d.transaction(ns,'readonly'),q=ns.map(n=>[n,t.objectStore(n).getAllKeys(),t.objectStore(n).getAll()]);t.oncomplete=()=>ok({version:d.version,rows:q.map(([n,k,v])=>[n,k.result,v.result])});t.onabort=()=>bad(t.error)})}finally{d.close()}},name);
const snapshot=(p,n)=>p.screenshot({path:resolve(out,n+'.png'),fullPage:true,animations:'disabled'});
const fixture=await decryptSimulationBackup(new Uint8Array(await readFile(process.env.OS_V15_MOBILE)),pass);
const v14=fixture.archive,v13=v14.base;
// V13 contains a native V11 backup when no revision registry was recorded.
// Create the missing V12 fixture with the real codec and an explicit empty registry.
const native=v13.base,v11=native.version===12?native.base:native;
assert.equal(v14.version,14);assert.equal(v13.version,13);assert.equal(v11.version,11);
const v12=native.version===12?native:revisionBackupWire(attachInvoiceRevisions(parseBackup(v11),{schema:1,histories:[]}));
assert.equal(v12.version,12);assert.equal(parseBackup(v12).version,12);
for(const source of [v11,v12,v13])parseDocumentVersionInitializationBackup(source);
console.log('LEGACY_FIXTURES '+JSON.stringify({native:native.version,versions:[v11.version,v12.version,v13.version,v14.version],v12Revisions:v12.revisions.histories.length}));
const expected=async source=>source.version===14?source:archiveBackupWire(parseDocumentVersionInitializationBackup(source),[]);
const cases=[{id:'JSON-V11',source:v11},{id:'JSON-V12',source:v12},{id:'JSON-V13',source:v13},{id:'JSON-V14',source:v14},{id:'encrypted-V13',source:v13,bytes:await encryptDocumentVersionBackup(v13,pass)},{id:'encrypted-V14',source:v14,bytes:await encryptArchiveBackup(v14,pass)},{id:'local-DB13',source:v12,live:true}];
try{
 for(const item of cases){
  const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true}),p=await ctx.newPage(),row={case:item.id,status:'FAIL'},errors=[],external=[];report.cases.push(row);p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(String(e)));ctx.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url())});
  const h=n=>p.getByRole('heading',{name:n,exact:true}).waitFor(),btn=n=>p.getByRole('button',{name:n,exact:true}),click=n=>btn(n).click(),label=n=>p.getByLabel(n,{exact:true});
  const download=async(button,path)=>{const d=p.waitForEvent('download');await click(button);await (await d).saveAs(path);return path};
  const secret=async()=>{await label('Nouvelle phrase secrète').fill(pass);await label('Confirmer la phrase secrète').fill(pass)};
  const migrate=async(tag,from)=>{await h('Sécuriser votre historique');assert.equal(await dbVersion(p),from);await secret();const file=await download('Exporter la copie chiffrée',resolve(out,item.id+'-'+tag+'.factea'));await p.getByText(/Copie .*chiffrée.*vérifiée/).waitFor();if(from===13)assert.match(await p.getByText(/Copie chiffrée vérifiée/).innerText(),/FACTEA-avant-migration-DB13-[\w-]+\.factea/);await label('Sélectionner la copie enregistrée').setInputFiles(file);await label('Phrase secrète de la copie').fill(pass);await p.getByRole('checkbox').check();await click('Vérifier et migrer');};
  try{
   if(item.live){
    // Construct the exact historical DB13 stores/settings from a real synthetic V12 backup.
    const b=parseBackup(item.source);
    await p.route(origin+'/seed-db13',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>synthetic DB13 fixture</title>'}));
    await p.goto(origin+'/seed-db13');
    await p.evaluate(async({name,b})=>{const d=await new Promise((ok,bad)=>{const r=indexedDB.open(name,13);r.onupgradeneeded=()=>{for(const [n,k] of Object.entries({documents:'id',settings:null,counters:'key',clients:'id',catalog:'id'}))r.result.createObjectStore(n,k?{keyPath:k}:undefined)};r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});try{await new Promise((ok,bad)=>{const t=d.transaction(['documents','settings','clients','catalog','counters'],'readwrite');for(const n of ['documents','clients','catalog','counters'])for(const x of b[n])t.objectStore(n).add(x);const s=t.objectStore('settings');s.add(1,'release-r9-verified');s.add(b.company,'company');for(const [k,v] of Object.entries({ledger:'r14-expense-ledger-v1',business:'r16-business-state-v1',modules:'r18-module-settings-v1',projects:'r19-projects-v1',costs:'r20-costs-v1',contracts:'r22-contracts-v1',revisions:'invoice-revisions-v1'}))if(b[k]!==undefined)s.add(b[k],v);t.oncomplete=ok;t.onabort=bad})}finally{d.close()}},{name,b});
    const before=await raw(p);assert.equal(before.version,13);await p.goto(origin+'/');await h('Sécuriser votre historique');await p.getByText(/DB13 → DB15/).waitFor();same(await raw(p),before);await snapshot(p,'local-DB13-before');
    // An authenticated but different copy must remain rejected, with a category-only diagnostic.
    const altered=structuredClone(b);assert.ok(altered.counters.length);altered.counters[0].last+=1;
    const {encryptBackup}=await import('../src/data/encryptedBackup.ts');
    const bytes=await encryptBackup(revisionBackupWire(altered),pass);
    await label('Sélectionner la copie enregistrée').setInputFiles({name:'different-counter.factea',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});await label('Phrase secrète de la copie').fill(pass);await p.getByRole('checkbox').check();await click('Vérifier et migrer');
    await p.getByRole('alert').filter({hasText:'Rubriques différentes : Compteurs'}).waitFor();same(await raw(p),before);assert.equal(await dbVersion(p),13);row.differentCopyRejectedWithoutWrite=true;await snapshot(p,'local-DB13-diagnostic');
    await click('Actualiser la revue');await h('Sécuriser votre historique');await p.getByText(/DB13 → DB15/).waitFor();
    await migrate('db13',13);
    await p.getByText(/DB15 → DB16/).waitFor();row.db13Preserved=true;
   }else{
    await p.goto(origin+'/');await h('Récupérer votre historique');assert.equal((await list(p)).length,0);await snapshot(p,item.id+'-admission');await click('Importer une ancienne sauvegarde JSON ou chiffrée');await label('Choisir une sauvegarde JSON').waitFor();
    if(item.id==='JSON-V12'){
     const invalid=structuredClone(v12);delete invalid.base.counters;
     await label('Choisir une sauvegarde JSON').setInputFiles({name:'missing-counters.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});await p.getByRole('alert').waitFor();assert.match(await p.getByRole('alert').innerText(),/compteurs/);assert.equal((await list(p)).length,0);row.missingCountersRejected=true;
    }
    if(item.bytes){await label('Choisir une sauvegarde chiffrée').setInputFiles({name:item.id+'.factea',mimeType:'application/octet-stream',buffer:Buffer.from(item.bytes)});await label('Phrase secrète de la copie').fill(pass);await click('Déchiffrer et vérifier');}
    else await label('Choisir une sauvegarde JSON').setInputFiles({name:item.id+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(item.source))});
    await p.getByText(/PDF archivés vérifiés :/).waitFor();assert.equal((await list(p)).length,0);assert.equal(await btn('Récupérer et ouvrir FACTEA').isEnabled(),false);await p.getByRole('checkbox').check();await click('Récupérer et ouvrir FACTEA');await h('Sécuriser votre historique');
   }
   await migrate('db15',15);await h('Mon espace de travail');await p.locator('.os-home[aria-busy=false]').waitFor();assert.equal(await dbVersion(p),16);assert.equal((await list(p)).length,1);await snapshot(p,item.id+'-restored');
   await p.getByRole('navigation',{name:'Navigation principale'}).getByRole('button',{name:'Réglages',exact:true}).click();await p.getByText('Sauvegardes et restauration',{exact:true}).click();await h('Sauvegarde locale');await click('Exporter une copie chiffrée');await secret();const path=await download('Créer la sauvegarde chiffrée',resolve(out,item.id+'-v15.factea'));await p.getByText('Copie chiffrée V15 créée et déchiffrement vérifié.',{exact:true}).waitFor();
   const actual=await decryptSimulationBackup(new Uint8Array(await readFile(path)),pass),want=await expected(item.source);assert.equal(archiveWireContent(actual.archive),archiveWireContent(want),item.id+' archive/content');assert.equal(actual.simulations.simulations.length,0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);row.status='PASS';row.version=16;row.pdfs=actual.archive.archives.length;row.exactArchive=true;
  }catch(e){row.error=String(e);await snapshot(p,item.id+'-failure').catch(()=>{})}finally{row.errors=errors;row.external=external;await ctx.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2))}
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok))}
console.log('LEGACY_RECOVERY '+JSON.stringify(report));if(report.cases.length!==cases.length||report.cases.some(c=>c.status!=='PASS'))process.exitCode=1;
