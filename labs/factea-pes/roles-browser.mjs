import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
import {build} from 'vite';
const engine=process.argv[2],out=resolve(process.env.PES_ROLES_EVIDENCE),root=await mkdtemp(join(tmpdir(),'pes-roles-')),origin='http://127.0.0.1:4196';
assert.ok(['chromium','webkit'].includes(engine));
await mkdir(out,{recursive:true});
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),content={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const pw=createRequire(process.env.SC_PLAYWRIGHT_PACKAGE)('playwright'),sha=b=>createHash('sha256').update(b).digest('hex');
const names=['factea-docu-lab-os18-company-7a111111-1111-4111-8111-111111111111','factea-docu-lab-os18-company-7b222222-2222-4222-8222-222222222222','factea-local-company-catalog-v1'];
// The two company databases are DB18; the independent company catalog is DB1.
const schema=Object.fromEntries(names.map((name,index)=>[name,index===2?1:18]));
const results={head,engine,scope:'os18-qa-only-role-projection',status:'FAIL',rows:[]};
let server,browser;
try{
 process.env.VITE_FACTEA_PES_ROLES='1';
 await build({mode:'os18-qualification',build:{outDir:root,emptyOutDir:true,rollupOptions:{input:['os18-app.html','labs/factea-pes/roles-fixture.html']}}});
 server=createServer(async(req,res)=>{try{
  const path=resolve(root,'.'+new URL(req.url,origin).pathname);assert.ok(path.startsWith(root+sep));
  const bytes=await readFile(path);res.writeHead(200,{'Content-Type':content[extname(path)]??'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);
 }catch{res.writeHead(404);res.end()}});
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(4196,'127.0.0.1',ok)});
 browser=await pw[engine].launch();results.browserVersion=browser.version();
 for(let repeat=1;repeat<=3;repeat++){
  const row={repeat,errors:[],external:[],actions:0};results.rows.push(row);
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const page=await ctx.newPage();
  page.on('pageerror',e=>row.errors.push(String(e)));
  await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():(row.external.push(new URL(r.request().url()).origin),r.abort()));
  const snapshot=()=>page.evaluate(async ({ns,schema})=>{
   const data={};
   for(const n of ns){
    const db=await new Promise((ok,fail)=>{const q=indexedDB.open(n);q.onupgradeneeded=()=>q.transaction.abort();q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error)});
    try{
     if(db.version!==schema[n])throw Error('Schéma recette différent pour '+n+': '+db.version+' au lieu de '+schema[n]);
     const stores=Array.from(db.objectStoreNames).sort(),rows=await new Promise((ok,fail)=>{const tx=db.transaction(stores,'readonly'),v={};tx.oncomplete=()=>ok(v);tx.onabort=()=>fail(tx.error);
      for(const k of stores){const s=tx.objectStore(k),a=s.getAllKeys(),b=s.getAll();b.onsuccess=()=>{v[k]=a.result.map((x,i)=>[x,b.result[i]])};}
     });
     data[n]={};
     for(const k of stores){const json=JSON.stringify(rows[k],(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));data[n][k]=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');}
    }finally{db.close()}
   }return data;
  },{ns:names,schema});
  const btn=n=>page.getByRole('button',{name:n,exact:true}),click=async n=>{row.actions++;await btn(n).click()};
  const folder=n=>page.getByRole('heading',{name:'Contacts · Atelier '+n+' fictif',exact:true}),deny=()=>page.getByRole('alert').filter({hasText:'Accès QA refusé.'}).waitFor();
  const photo=async label=>{const file='roles-'+repeat+'-'+label+'.png',bytes=await page.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});return {file,sha256:sha(bytes)}};
  try{
   assert.equal((await page.goto(origin+'/labs/factea-pes/roles-fixture.html'))?.status(),200);
   await page.waitForFunction(()=>typeof window.seedRoles==='function');await page.evaluate(()=>window.seedRoles());
   const before=await snapshot();assert.ok(Object.values(before).every(x=>Object.keys(x).length>0));
   assert.equal((await page.goto(origin+'/os18-app.html?companies=1'))?.status(),200);
   await page.getByText('Recette des rôles non activée. Aucune donnée ouverte.',{exact:true}).waitFor();
   assert.deepEqual(await snapshot(),before);
   const start=performance.now();assert.equal((await page.goto(origin+'/os18-app.html?roles=1'))?.status(),200);
   await page.getByRole('heading',{name:'FACTEA · Droits QA DB18',exact:true}).waitFor();
   await click('Responsable A');await click('Atelier A fictif');await folder('A').waitFor();await btn('Client A fictif').waitFor();assert.equal(await btn('Client B fictif').count(),0);
   assert.deepEqual(await snapshot(),before);
   await click('Client A fictif');row.actions++;await page.getByLabel('Nouveau nom fictif').fill('Client A vérifié');
   await click('Enregistrer le contact QA');await page.getByRole('status').filter({hasText:'Contact fictif modifié.'}).waitFor();await btn('Client A vérifié').waitFor();
   const after=await snapshot();
   assert.notEqual(after[names[0]].clients,before[names[0]].clients);
   assert.deepEqual({...after,[names[0]]:{...after[names[0]],clients:before[names[0]].clients}},before);
   row.writeProof=await photo('allowed');
   await click('Atelier B fictif');await deny();assert.equal(await folder('B').count(),0);assert.equal(await btn('Client B fictif').count(),0);assert.equal(await btn('Client A vérifié').count(),0);assert.deepEqual(await snapshot(),after);
   await click('Lecteur B');await click('Atelier B fictif');await folder('B').waitFor();await btn('Client B fictif').waitFor();assert.equal(await btn('Client A vérifié').count(),0);assert.deepEqual(await snapshot(),after);
   await click('Client B fictif');row.actions++;await page.getByLabel('Nouveau nom fictif').fill('Non autorisé');
   await click('Enregistrer le contact QA');await deny();await btn('Client B fictif').waitFor();assert.equal(await btn('Non autorisé').count(),0);assert.deepEqual(await snapshot(),after);
   row.roleProof=await photo('write-denied');
   await click('Atelier A fictif');await deny();assert.equal(await folder('A').count(),0);assert.equal(await btn('Client A vérifié').count(),0);assert.equal(await btn('Client B fictif').count(),0);assert.deepEqual(await snapshot(),after);
   row.scopeProof=await photo('company-denied');
   await page.reload();await page.getByRole('heading',{name:'FACTEA · Droits QA DB18',exact:true}).waitFor();
   assert.equal(await folder('A').count(),0);assert.equal(await folder('B').count(),0);
   await click('Responsable A');await click('Atelier A fictif');await btn('Client A vérifié').waitFor();
   assert.deepEqual(await snapshot(),after);assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);
   row.seconds=Number(((performance.now()-start)/1000).toFixed(3));
   row.observed={db18:true,companies:2,profiles:2,unrestrictedAppNotMounted:true,ownerReadWriteA:true,readerReadB:true,readerWriteDenied:true,ownerBReadDenied:true,readerAReadDenied:true,onlyExpectedContactStoreChanged:true,denialsPreservedAllStores:true,reloadExact:true};
   row.status='PASS';
  }catch(e){row.status='FAIL';row.failure=String(e);await photo('failure').catch(()=>{});throw e}finally{await ctx.close()}
 }
 results.status='PASS';
}finally{
 await writeFile(join(out,'report.json'),JSON.stringify(results,null,2)+'\n');
 console.log('PES_DB18_ROLES',JSON.stringify({status:results.status,head,engine,repetitions:results.rows.map(r=>r.status)}));
 await browser?.close();if(server)await new Promise(ok=>server.close(ok));await rm(root,{recursive:true,force:true});
}
