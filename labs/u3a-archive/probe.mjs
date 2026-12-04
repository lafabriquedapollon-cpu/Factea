import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const engine=process.argv[2],mode=process.argv[3]||'candidate',out=process.env.PROOF;
assert(['chromium','webkit'].includes(engine));assert(['candidate','before'].includes(mode));assert(out);
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
const origin='http://127.0.0.1:18779';
const entry=process.cwd()+'/u3a-rescue-entry.tsx';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','18779','--strictPort'],{stdio:'inherit'});let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===99)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,100))}
 fs.mkdirSync(out,{recursive:true});browser=await(engine==='webkit'?webkit:chromium).launch();const p=await browser.newPage({viewport:{width:390,height:844}});
 p.on('pageerror',e=>console.error('U3A_PAGE_ERROR',String(e)));
 await p.route(origin+'/lab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/u3a-rescue-entry.tsx"></script></body></html>'}));
 const common= "import React from 'react';import {createRoot} from 'react-dom/client';import {RescueScreen} from '/src/components/RescueScreen.tsx';import '/src/style.css';";
 if(mode==='candidate'){
 fs.writeFileSync(entry,common+"window.renderRescue=labName=>createRoot(document.getElementById('root')).render(React.createElement(RescueScreen,{labName}));");
 await p.goto(origin+'/lab.html');await p.waitForFunction(()=>!!window.renderRescue);
 const report=await p.evaluate(async()=>{
 const D=await import('/src/domain/documents.ts'),R=await import('/src/data/documentVersionRepository.ts'),B=await import('/src/data/backup.ts'),K=await import('/src/data/documentVersionBackup.ts'),C=await import('/src/data/encryptedBackup.ts'),L=await import('/src/data/release.ts'),P=await import('/src/domain/presentation.ts'),PDF=await import('/src/pdf/render.ts');
 const checks=[],check=async(name,fn)=>{try{await fn();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:String(e)})}},ok=(x,m='assertion')=>{if(!x)throw Error(m)};
 const enc=new TextEncoder(),dec=new TextDecoder(),from=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),b64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)},hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}),done=t=>new Promise((res,rej)=>{t.oncomplete=res;t.onabort=()=>rej(t.error||Error('abort'));t.onerror=()=>{}});
 const repo=new R.DocumentVersionLabRepository('factea-docu-lab-u3a-source'),company={...D.defaultCompany(),name:'DEMO',address:'Rabat',onboardingCompleted:true};await repo.put('settings',company,'company');
 for(const type of ['FACTURE','DEVIS','BL','BC','PROFORMA','CANCELLED']){
 const d=await repo.finalize({...D.newDocument(type==='CANCELLED'?'BC':type,20),client:'CLIENT LAB '+type,object:'Objet',lines:[{id:crypto.randomUUID(),designation:'Article TEST',unit:'Pièce',quantity:2,unitPriceHT:100,vatRate:20,discountPercent:0}]},await repo.company());
 if(type==='CANCELLED')await repo.cancel(d.id,d);else await repo.saveVersion(await repo.readVersions(),d.id,{parent:1,patch:{},presentation:{theme:'atlas',options:{...P.defaultPresentation(),hideDate:true},issuer:d.issuerSnapshot},reason:'Présentation lab'},new Date(Date.now()+1000));
 }
 const backup=await B.exportUnifiedBackup(repo),wire=K.documentVersionBackupWire(backup.base,backup.versions),rows=[];
 for(const chain of backup.versions.native)for(const v of chain.entries){
  let optionsSupported=true,error=null;
  const render=(opts)=>new Uint8Array(PDF.renderPdf(v.document,backup.base.company,v.presentation.theme,opts).pdf.output('arraybuffer'));
  let bytes,second;try{bytes=render(v.presentation.options);second=render(v.presentation.options)}catch(e){optionsSupported=false;error=String(e);bytes=render(undefined);second=render(undefined)}
  const sha=await hash(bytes);rows.push({id:chain.documentId+':'+v.version,type:v.document.type,version:v.version,optionsSupported,error,sha,secondSha:await hash(second),size:bytes.length,bytes,b64:b64(bytes)});
 }
 await check('actual snapshots and PDF signatures',async()=>{ok(rows.length===11);for(const r of rows)ok(dec.decode(r.bytes.slice(0,5))==='%PDF-'&&r.sha===await hash(r.bytes))});
 // Separate synthetic DB, no schema or writer changes in FACTEA.
 const open=()=>new Promise((res,rej)=>{const r=indexedDB.open('factea-u3a-probe-only',1);r.onupgradeneeded=()=>{for(const s of ['versions','bytes','inline'])r.result.createObjectStore(s)};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
 const db=await open(),read=async(s,k)=>{const t=db.transaction(s,'readonly'),p=done(t),v=await req(t.objectStore(s).get(k));await p;return v};
 const write=async(f,abort=false)=>{const t=db.transaction(['versions','bytes'],'readwrite'),p=done(t);t.objectStore('versions').add({hash:f.sha,size:f.size},f.id);t.objectStore('bytes').add(f.bytes,f.id);if(abort)t.abort();return p};
 await check('A inline base64 roundtrip',async()=>{const t=db.transaction('inline','readwrite'),p=done(t);for(const f of rows)t.objectStore('inline').add({sha:f.sha,b64:f.b64},f.id);await p;for(const f of rows)ok(await hash(from((await read('inline',f.id)).b64))===f.sha)});
 const start=performance.now();await check('B insert metadata and bytes atomically',async()=>{for(const f of rows)await write(f)});const insertMs=performance.now()-start;
 await check('B exact read',async()=>{for(const f of rows){const a=await read('versions',f.id),b=await read('bytes',f.id);ok(a.hash===f.sha&&b.length===f.size&&await hash(b)===f.sha)}});
 await check('B explicit abort leaves neither row (not actual quota exhaustion)',async()=>{let fail=false;try{await write({...rows[0],id:'abort'},true)}catch{fail=true}ok(fail&&await read('bytes','abort')===undefined&&await read('versions','abort')===undefined)});
 await check('B concurrent insertion one winner',async()=>{const a={...rows[0],id:'race'},b={...rows[1],id:'race'},r=await Promise.allSettled([write(a),write(b)]);ok(r.filter(x=>x.status==='fulfilled').length===1);const m=await read('versions','race'),bytes=await read('bytes','race');ok(m.hash===await hash(bytes)&&[a.sha,b.sha].includes(m.hash))});
 await check('B overwrite rejected',async()=>{let fail=false;try{await write({...rows[1],id:rows[0].id})}catch{fail=true}ok(fail&&await hash(await read('bytes',rows[0].id))===rows[0].sha)});
 const archives=rows.map(({id,sha,size,b64})=>({id,sha,size,b64})),wirePlus={...wire,archives},plain=enc.encode(JSON.stringify(wirePlus));
 await check('Existing V13 parser refuses archive fields (new format required)',async()=>{let fail=false;try{K.parseDocumentVersionBackup(wirePlus)}catch{fail=true}ok(fail)});
 await check('Actual V13 encrypted base roundtrip',async()=>{const bytes=await C.encryptDocumentVersionBackup(wire,'synthetic lab phrase'),restored=await C.decryptDocumentVersionBackup(bytes,'synthetic lab phrase');ok(restored.versions.native.length===6&&restored.versions.native.reduce((n,c)=>n+c.entries.length,0)===11)});
 await check('B authenticated extended wire prototype (not product codec)',async()=>{const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),material=await crypto.subtle.importKey('raw',enc.encode('synthetic lab passphrase'),'PBKDF2',false,['deriveKey']),key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);const c=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain),opened=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,c)));for(const x of opened.archives)ok(await hash(from(x.b64))===x.sha);const corrupted=new Uint8Array(c);corrupted[0]^=1;let reject=false;try{await crypto.subtle.decrypt({name:'AES-GCM',iv},key,corrupted)}catch{reject=true}ok(reject)});
 await check('B coherent readonly snapshot and write rejection',async()=>{const t=db.transaction(['versions','bytes'],'readonly'),p=done(t),a=t.objectStore('versions'),b=t.objectStore('bytes');let denied=false;try{b.put(new Uint8Array([1]),'forbidden')}catch(e){denied=e.name==='ReadOnlyError'}const pairs=await Promise.all(rows.map(async f=>[await req(a.get(f.id)),await req(b.get(f.id))]));await p;ok(denied);for(const [m,bytes] of pairs)ok(m.hash===await hash(bytes))});
 await check('B reopen exact bytes',async()=>{db.close();const fresh=await open(),t=fresh.transaction('bytes','readonly'),p=done(t),values=await Promise.all(rows.map(f=>req(t.objectStore('bytes').get(f.id))));await p;for(let i=0;i<rows.length;i++)ok(await hash(values[i])===rows[i].sha);fresh.close()});
 const target=new R.DocumentVersionLabRepository('factea-docu-lab-u3a-rescue');await L.initializeDocumentVersionLab(wire,target);window.renderRescue(target.name);
 let estimate={status:'unavailable',reason:'StorageManager.estimate absent'};
 if(typeof navigator.storage?.estimate==='function'){
  try{estimate={status:'reported',...await navigator.storage.estimate()}}
  catch(e){estimate={status:'unavailable',reason:String(e)}}
 }
 return {checks,rows:rows.map(({bytes,b64,...x})=>({...x,base64Bytes:b64.length})),baseWireBytes:enc.encode(JSON.stringify(wire)).length,extendedWireBytes:plain.length,maxBackupBytes:C.MAX_BACKUP_BYTES,rawBytes:rows.reduce((n,x)=>n+x.size,0),base64Bytes:rows.reduce((n,x)=>n+x.b64.length,0),insertMs,estimate,scope:'Actual FACTEA render and V13 codec; generic archive prototype only, no integration, quota exhaustion or product migration',base:wire.base};
 });
 const {base,...metrics}=report;fs.writeFileSync(out+'/u3a-report.json',JSON.stringify(metrics,null,2));fs.writeFileSync(out+'/baseline-v12.json',JSON.stringify(base));console.log('U3A_REPORT',JSON.stringify(metrics));
 assert(metrics.checks.every(x=>x.pass),JSON.stringify(metrics.checks));
 }else{
 const base=JSON.parse(fs.readFileSync(process.env.BASE_WIRE,'utf8'));
 fs.writeFileSync(entry,common+"import {initializeRelease} from '/src/data/release.ts';window.startBefore=async wire=>{await initializeRelease(wire);createRoot(document.getElementById('root')).render(React.createElement(RescueScreen));};");
 await p.goto(origin+'/lab.html');await p.waitForFunction(()=>!!window.startBefore);await p.evaluate(w=>window.startBefore(w),base);
 }
 const btn=p.getByRole('button',{name:'Lire la base locale',exact:true});await p.getByRole('checkbox').check();await btn.click();await p.getByRole('button',{name:'Exporter la copie chiffrée de secours',exact:true}).waitFor();
 for(const width of [390,430,768]){await p.setViewportSize({width,height:844});await p.evaluate(()=>scrollTo(0,0));assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:out+'/'+mode+'-rescue-'+width+'.png',fullPage:true})}
 console.log('U3A_RESCUE_CAPTURE_PASS',engine,mode);
}finally{if(browser)await browser.close();server.kill();fs.rmSync(entry,{force:true})}
