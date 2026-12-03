import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const engine=process.argv[2],root=process.env.PROOF;
assert(['chromium','webkit'].includes(engine)&&root);
const pw=createRequire(import.meta.url)(process.env.PW_PATH);
const fixtures=['original','reset','above','below','non-fiscale'].map(name=>{
 const data=fs.readFileSync(root+'/FACTURE-'+name+'.pdf');
 return {name,sha:createHash('sha256').update(data).digest('hex'),b64:data.toString('base64')};
});
const server=http.createServer((q,r)=>{r.setHeader('Content-Type','text/html');r.end('<!doctype html><title>archive lab</title>')});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await pw[engine].launch();
 const ctx=await browser.newContext({serviceWorkers:'block'}),external=[];
 await ctx.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();external.push(r.request().url());return r.abort()});
 const page=await ctx.newPage();await page.goto(origin);
 const report=await page.evaluate(async fixtures=>{
  const checks=[], enc=new TextEncoder(),dec=new TextDecoder();
  const ok=(v,m='assertion failed')=>{if(!v)throw Error(m)};
  const check=async(name,fn)=>{try{await fn();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:String(e)})}};
  const reject=async fn=>{let yes=false;try{await fn()}catch{yes=true}ok(yes,'expected rejection')};
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const b64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
  const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  const rq=r=>new Promise((a,b)=>{r.onsuccess=()=>a(r.result);r.onerror=()=>b(r.error)});
  const done=t=>new Promise((a,b)=>{t.oncomplete=a;t.onabort=()=>b(t.error||Error('abort'));t.onerror=()=>{}});
  const open=async name=>{let r=indexedDB.open(name,1);r.onupgradeneeded=()=>{r.result.createObjectStore('files',{keyPath:'key'});r.result.createObjectStore('meta')};return rq(r)};
  const db=await open('archive-lab'),db2=await open('archive-lab');
  const all=d=>rq(d.transaction('files').objectStore('files').getAll());
  const entry=async(f,kind,provenance,doc='fixture-invoice')=>{const b=bytes(f.b64);ok(await hash(b)===f.sha);return {key:JSON.stringify([doc,kind,provenance,f.sha]),doc,kind,provenance,sha:f.sha,data:b.buffer}};
  const put=async(d,e,{abort=false,limit=8*1024*1024}={})=>{
   const t=d.transaction(['files','meta'],'readwrite'),finished=done(t),s=t.objectStore('files');let result;
   const r=s.getAll();r.onsuccess=()=>{const rows=r.result;const existing=rows.find(x=>x.key===e.key);if(existing){if(b64(new Uint8Array(existing.data))!==b64(new Uint8Array(e.data))){t.abort();return}result='duplicate';return}if(rows.reduce((a,x)=>a+x.data.byteLength,0)+e.data.byteLength>limit){t.abort();return}s.add(e);t.objectStore('meta').put(rows.length+1,'count');result='stored';if(abort)t.abort()};
   await finished;return result;
  };
  const egress=async(d,e,callback,opts)=>{await put(d,e,opts);const stored=await rq(d.transaction('files').objectStore('files').get(e.key));ok(stored&&await hash(stored.data)===e.sha,'committed bytes mismatch');return callback(new Blob([stored.data],{type:'application/pdf'}))};
  const pack=async d=>({schema:1,files:await Promise.all((await all(d)).map(async({data,...e})=>({...e,b64:b64(new Uint8Array(data))})))});
  const restore=async(d,p,{abort=false,limit=8*1024*1024}={})=>{
   ok(p.schema===1&&Array.isArray(p.files)&&Object.keys(p).sort().join(',')==='files,schema');ok(enc.encode(JSON.stringify(p)).length<=50*1024*1024);
   const rows=[],seen=new Set();
   for(const {b64:s,...e} of p.files){const b=bytes(s);ok(b64(b)===s&&await hash(b)===e.sha);ok(e.key===JSON.stringify([e.doc,e.kind,e.provenance,e.sha])&&!seen.has(e.key));seen.add(e.key);rows.push({...e,data:b.buffer})}
   const t=d.transaction('files','readwrite'),finished=done(t),store=t.objectStore('files'),r=store.getAll();
   r.onsuccess=()=>{const existing=new Map(r.result.map(x=>[x.key,x]));let total=r.result.reduce((n,x)=>n+x.data.byteLength,0);for(const e of rows){const old=existing.get(e.key);if(old){if(b64(new Uint8Array(old.data))!==b64(new Uint8Array(e.data))){t.abort();return}}else{total+=e.data.byteLength;if(total>limit){t.abort();return}store.add(e)}}if(abort)t.abort()};
   await finished;
  };
  const same=async(d,p)=>ok(JSON.stringify(await pack(d))===JSON.stringify(p),'archive mismatch');
  const [orig,reset,above,below,nf]=fixtures;
  const a=await entry(orig,'standard','finalization'),b=await entry(reset,'standard','export-attempt'),c=await entry(orig,'unverified','user-import'),n=await entry(nf,'non-fiscal','export-attempt');
  await check('fixture byte integrity',async()=>{for(const f of fixtures)ok(await hash(bytes(f.b64))===f.sha&&b64(bytes(f.b64))===f.b64)});
  await check('A exact finalization snapshot',async()=>{await put(db,a);ok(await hash((await all(db))[0].data)===orig.sha)});
  await check('B exact bytes after committed transaction',async()=>{const v=await egress(db,b,async blob=>{ok((await all(db2)).some(x=>x.key===b.key));return hash(new Uint8Array(await blob.arrayBuffer()))});ok(v===reset.sha)});
  await check('B concurrent same file idempotence',async()=>{const e=await entry(above,'personalized','export-attempt');const r=await Promise.all([put(db,e),put(db2,e)]);ok(r.sort().join(',')==='duplicate,stored');ok((await all(db)).filter(x=>x.key===e.key).length===1)});
  await check('B distinct export artifacts coexist',async()=>{const e=await entry(below,'personalized','export-attempt');await put(db,e);ok((await all(db)).filter(x=>x.kind==='personalized').length===2)});
  await check('B rollback blocks egress',async()=>{const e=await entry(orig,'standard','export-attempt','other-doc'),before=await pack(db);let calls=0;await reject(()=>egress(db,e,()=>calls++,{abort:true}));ok(calls===0);await same(db,before)});
  await check('B simulated quota refusal blocks egress',async()=>{const e=await entry(orig,'standard','export-attempt','other-doc'),before=await pack(db);let calls=0;await reject(()=>egress(db,e,()=>calls++,{limit:1}));ok(calls===0);await same(db,before)});
  await check('C import provenance remains unverified',async()=>{await put(db,c);ok(c.sha===a.sha&&c.key!==a.key);ok((await all(db)).find(x=>x.key===c.key).kind==='unverified')});
  await check('non-fiscal isolated by provenance',async()=>{await put(db,n);const rows=await all(db);ok(rows.some(x=>x.key===n.key)&&rows.some(x=>x.kind==='standard')&&rows.filter(x=>x.kind==='standard').every(x=>x.sha!==n.sha))});
  const p=await pack(db),copy=await open('restore-lab');
  await check('fresh DB exact restoration',async()=>{ok(p.files.length===6,'archive must contain all six entries');await restore(copy,p);await same(copy,p)});
  await check('older backup cannot erase files',async()=>{ok(p.files.length===6);await restore(copy,{schema:1,files:p.files.slice(0,1)});await same(copy,p)});
  await check('tampered bytes refused',async()=>{ok(p.files.length===6);const bad=structuredClone(p);bad.files.at(-1).b64=b64(Uint8Array.of(1,2,3));await reject(()=>restore(copy,bad));await same(copy,p)});
  await check('duplicate manifest key refused',async()=>{ok(p.files.length===6);await reject(()=>restore(copy,{schema:1,files:[...p.files,p.files[0]]}));await same(copy,p)});
  await check('forced restore rollback',async()=>{ok(p.files.length===6);const d=await open('rollback-lab');await reject(()=>restore(d,p,{abort:true}));ok((await all(d)).length===0);d.close()});
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),plain=enc.encode(JSON.stringify(p)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain));
  await check('AES-GCM exact restoration',async()=>{ok(p.files.length===6);const d=await open('encrypted-lab');await restore(d,JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher))));await same(d,p);d.close()});
  await check('AES-GCM rejects tampering and wrong key',async()=>{const bad=cipher.slice();bad[0]^=1;await reject(()=>crypto.subtle.decrypt({name:'AES-GCM',iv},key,bad));const wrong=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['decrypt']);await reject(()=>crypto.subtle.decrypt({name:'AES-GCM',iv},wrong,cipher))});
  await check('restore rejects conflicting stored bytes',async()=>{ok(p.files.length===6);const d=await open('conflict-lab');const victim=p.files[0],{b64:_,...meta}=victim;const t=d.transaction('files','readwrite'),finished=done(t);t.objectStore('files').add({...meta,data:Uint8Array.of(1,2,3).buffer});await finished;const before=await pack(d);await reject(()=>restore(d,p));await same(d,before);d.close()});
  await check('restore cumulative capacity rollback',async()=>{ok(p.files.length===6);const d=await open('capacity-lab');await restore(d,{schema:1,files:p.files.slice(0,1)});const before=await pack(d);await reject(()=>restore(d,p,{limit:bytes(p.files[0].b64).length}));await same(d,before);d.close()});
  await check('preparation reads durable exact bytes',async()=>{let prepared=null,epoch=0;const prepare=async(e,delay)=>{const ticket=++epoch;await put(db,e);const stored=await rq(db.transaction('files').objectStore('files').get(e.key));ok(await hash(stored.data)===e.sha);await delay;if(ticket===epoch)prepared={key:e.key,file:new File([stored.data],'fixture.pdf',{type:'application/pdf'})}};let release;const slow=new Promise(r=>release=r);const first=prepare(a,slow);await prepare(b,Promise.resolve());release();await first;ok(prepared.key===b.key&&await hash(await prepared.file.arrayBuffer())===b.sha);epoch++;prepared=null;ok(prepared===null)});
  db.close();db2.close();copy.close();
  return {checks,archiveJsonBytes:plain.length,originalResetEqual:orig.sha===reset.sha,fixtureHashes:fixtures.map(({name,sha})=>({name,sha})),scope:'isolated IndexedDB ArrayBuffer/WebCrypto; egress callback simulated; labels supplied by fixtures; no FACTEA repository or production codec integration'};
 },fixtures);
 report.engine=engine;report.external=external;fs.writeFileSync(root+'/pdf-archive-lab-'+engine+'.json',JSON.stringify(report,null,2));console.log('PDF_ARCHIVE_LAB',engine,report.checks.filter(x=>x.pass).length+'/'+report.checks.length,JSON.stringify(report.checks.filter(x=>!x.pass)));assert.equal(report.checks.length,19);assert(report.checks.every(x=>x.pass));assert.deepEqual(external,[]);
}finally{await browser?.close();server.close()}
