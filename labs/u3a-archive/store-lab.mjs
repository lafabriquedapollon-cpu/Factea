import {LEDGER_KEY} from '../../src/data/expenseLedger.ts';
import {BUSINESS_KEY} from '../../src/data/businessState.ts';
import {MODULE_SETTINGS_KEY} from '../../src/data/moduleSettings.ts';
import {PROJECTS_KEY} from '../../src/data/projectRegistry.ts';
import {COSTS_KEY} from '../../src/data/costRegistry.ts';
import {CONTRACTS_KEY} from '../../src/data/contractRegistry.ts';
// Lab-only DB15 proof. Never import from application.
const STORE='pdfArchives',INDEX='lab-pdf-archive-index',enc=new TextEncoder(),dec=new TextDecoder(),MAX=50*1024*1024;
const ok=(v,m)=>{if(!v)throw Error(m)};
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const done=t=>new Promise((res,rej)=>{t.oncomplete=res;t.onabort=()=>rej(t.error||Error('abort'));t.onerror=()=>{}});
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const b64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
const from=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const key=(id,v)=>JSON.stringify([id,v]),order=a=>a.sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0),meta=({id,snapshotSha,sha,bytes})=>({id,snapshotSha,sha,size:bytes.length});
const named=n=>ok(n.startsWith('factea-docu-lab-u3b-'),'lab only');
export function makeStore({K,B,S,Schema,L,I}){
 const same=(a,b)=>S.recordSnapshot(a)===S.recordSnapshot(b);
 const entries=x=>[...x.versions.native,...x.versions.continuations].flatMap(c=>c.entries.map(entry=>({id:key(c.documentId,entry.version),entry})));
 const archive=async(id,entry,bytes)=>({id,snapshotSha:await hash(enc.encode(S.recordSnapshot(entry))),sha:await hash(bytes),bytes:new Uint8Array(bytes)});
 const open=async(n,version)=>{named(n);const e=(await indexedDB.databases()).find(x=>x.name===n);ok(e,'absent');ok(e.version===version,'wrong DB version');const r=indexedDB.open(n);r.onupgradeneeded=()=>r.transaction.abort();const db=await req(r);if(db.version!==version){db.close();throw Error('wrong DB version')}db.onversionchange=()=>db.close();return db};
 // Callback-based reads keep all subsequent writes inside the same active transaction.
 const collect=(tx,finish)=>{const names=Array.from(tx.objectStoreNames),result={};let left=names.length*2;for(const n of names){const s=tx.objectStore(n),a=s.getAllKeys(),b=s.getAll();let k,v;const receive=()=>{if(k&&v)result[n]=k.map((key,i)=>[key,v[i]]);if(--left===0)finish(result)};a.onsuccess=()=>{k=a.result;receive()};b.onsuccess=()=>{v=b.result;receive()}}};
 const readRaw=async(n,v)=>{const db=await open(n,v);try{const t=db.transaction(Array.from(db.objectStoreNames),'readonly'),p=done(t);let result;collect(t,x=>{result=x});await p;return result}finally{db.close()}};
 const withoutArchive=x=>{const {pdfArchives,...rest}=x;return {...rest,settings:rest.settings.filter(([k])=>k!==INDEX)}};
 const buildWire=async x=>{
  const s=Object.fromEntries(x.settings),values=n=>x[n].map(([,v])=>v);
  ok(s[L.READY_KEY]===1&&s.company&&s[K.DOCUMENT_VERSION_KEY],'unready or missing registry');
  const known=new Set([L.READY_KEY,'company',K.DOCUMENT_VERSION_KEY,I.INVOICE_REVISIONS_KEY,INDEX,LEDGER_KEY,BUSINESS_KEY,MODULE_SETTINGS_KEY,PROJECTS_KEY,COSTS_KEY,CONTRACTS_KEY]);
  ok(x.settings.every(([k])=>known.has(k)),'unknown lab setting');
  const fields={ledger:s[LEDGER_KEY],business:s[BUSINESS_KEY],modules:s[MODULE_SETTINGS_KEY],projects:s[PROJECTS_KEY],costs:s[COSTS_KEY],contracts:s[CONTRACTS_KEY]};
  const version=fields.contracts!==undefined?10:fields.business?.valuation!==undefined?9:fields.costs!==undefined?8:fields.projects!==undefined?7:fields.modules!==undefined?6:fields.business!==undefined?5:fields.ledger!==undefined?4:3;
  const base=B.attachInvoiceRevisions(B.parseBackup(B.databaseBackup({version,...Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==undefined)),documents:values('documents'),clients:values('clients'),catalog:values('catalog'),counters:values('counters'),company:s.company,exportedAt:'2026-12-04T00:00:00.000Z'},14)),s[I.INVOICE_REVISIONS_KEY]);
  return K.documentVersionBackupWire(base,s[K.DOCUMENT_VERSION_KEY]);
 };
 const verify=async(rows,base)=>{const lookup=new Map(entries(K.parseDocumentVersionBackup(base)).map(x=>[x.id,x.entry])),seen=new Set();for(const a of rows){
  ok(typeof a.id==='string'&&lookup.has(a.id),'archive reference invalid');ok(!seen.has(a.id),'duplicate archive');seen.add(a.id);
  ok(a.bytes instanceof Uint8Array&&a.bytes.length>5&&a.bytes.length<=MAX,'archive bytes invalid');ok(a.snapshotSha===await hash(enc.encode(S.recordSnapshot(lookup.get(a.id)))),'snapshot hash mismatch');
  ok(a.sha===await hash(a.bytes),'PDF hash mismatch');ok(dec.decode(a.bytes.slice(0,5))==='%PDF-','PDF signature invalid');
 }};
 const upgrade=async(n,expected,rows=[],abort=false)=>{named(n);const check=await readRaw(n,14);ok(same(check,expected),'stale DB14');await verify(rows,await buildWire(expected));
  return new Promise((resolve,reject)=>{const r=indexedDB.open(n,15);let reason;
   r.onblocked=()=>reject(Error('blocked'));r.onerror=()=>reject(reason||r.error);r.onupgradeneeded=e=>{const tx=r.transaction;
    try{ok(e.oldVersion===14&&r.result.objectStoreNames.length===Object.keys(Schema.STORE_KEYS).length,'wrong schema');
      collect(tx,raw=>{try{ok(same(raw,expected),'stale DB14');const a=r.result.createObjectStore(STORE);for(const row of rows)a.add(row,row.id);tx.objectStore('settings').add(order(rows.map(meta)),INDEX);if(abort){reason=Error('abort injected');tx.abort()}}catch(e){reason=e;tx.abort()}});
    }catch(e){reason=e;tx.abort()}
   };r.onsuccess=()=>{r.result.close();resolve()};
  });
 };
 const storedRows=x=>x.pdfArchives.map(([k,v])=>{ok(k===v.id,'archive reference key mismatch');return v});
 const index=x=>Object.fromEntries(x.settings)[INDEX];
 const exportWire=async raw=>{const base=await buildWire(raw),rows=order(storedRows(raw));await verify(rows,base);const idx=index(raw);ok(same(idx,rows.map(meta)),'archive index mismatch');return {version:14,base,index:idx,archives:rows.map(({bytes,...r})=>({...r,b64:b64(bytes)}))}};
 const validateWire=async(w,limit=MAX)=>{ok(w&&Object.keys(w).sort().join(',')==='archives,base,index,version'&&w.version===14&&w.base?.version===13&&Array.isArray(w.archives)&&Array.isArray(w.index),'invalid archive wire');ok(enc.encode(JSON.stringify(w)).length<=limit,'backup budget exceeded');
  const base=K.parseDocumentVersionBackup(w.base);const archives=order(w.archives.map(r=>{ok(r&&Object.keys(r).sort().join(',')==='b64,id,sha,snapshotSha'&&typeof r.b64==='string','invalid archive row');const bytes=from(r.b64);ok(b64(bytes)===r.b64,'invalid base64');return {id:r.id,sha:r.sha,snapshotSha:r.snapshotSha,bytes}}));await verify(archives,w.base);ok(same(w.index,archives.map(meta)),'archive index mismatch');return {base:w.base,archives,parsed:base}
 };
 const add=async(n,expected,rows,inject=false,limit=MAX)=>{ok(expected.pdfArchives,'stale DB15');const existing=storedRows(expected);await verify(rows,await buildWire(expected));ok(!rows.some(r=>existing.some(x=>x.id===r.id)),'duplicate archive');const combined=order([...existing,...rows]),next=combined.map(meta);const base=await buildWire(expected);
  await validateWire({version:14,base,index:next,archives:combined.map(({bytes,...r})=>({...r,b64:b64(bytes)}))},limit);
  const db=await open(n,15);try{const t=db.transaction(Array.from(db.objectStoreNames),'readwrite'),p=done(t);let reason;collect(t,raw=>{try{ok(same(raw,expected),'stale snapshot');const a=t.objectStore(STORE);for(const r of rows)a.add(r,r.id);t.objectStore('settings').put(next,INDEX);if(inject)a.add(rows[0],rows[0].id)}catch(e){reason=e;t.abort()}});try{await p}catch(e){throw reason||e}}finally{db.close()}
 };
 const assertReadonly=async n=>{const db=await open(n,15);try{const t=db.transaction(STORE,'readonly'),p=done(t);let denied=false;try{t.objectStore(STORE).put({},'forbidden')}catch(e){denied=e.name==='ReadOnlyError'}await p;ok(denied,'readonly write admitted')}finally{db.close()}};
 const corruptForTest=async(n,id)=>{const db=await open(n,15);try{const t=db.transaction(STORE,'readwrite'),p=done(t),a=t.objectStore(STORE),r=a.get(id);r.onsuccess=()=>{const v=r.result;v.bytes[0]^=1;a.put(v,id)};await p}finally{db.close()}};
 // Merge proof: existing FACTEA restore planner runs in a separate initialized DB14 staging database.
 // Commit the validated complete staged snapshot and immutable union under a single DB15 CAS.
 const mergeRows=async(local,incoming,base)=>{
  const map=new Map(local.map(r=>[r.id,r]));
  for(const r of incoming){const previous=map.get(r.id);ok(!previous||same(previous,r),'archive divergence');if(!previous)map.set(r.id,r)}
  const rows=order([...map.values()]);await verify(rows,base);return rows
 };
 const commitMerge=async(n,expected,staged,incoming,inject=false)=>{
  const local=await validateWire(await exportWire(expected)),remote=await validateWire(incoming),base=await buildWire(staged);
  const merged=await mergeRows(local.archives,remote.archives,base),idx=merged.map(meta);
  const wire={version:14,base,index:idx,archives:merged.map(({bytes,...r})=>({...r,b64:b64(bytes)}))};await validateWire(wire);
  const db=await open(n,15);
  try{const t=db.transaction(Array.from(db.objectStoreNames),'readwrite'),p=done(t);let reason;
   collect(t,raw=>{try{
    ok(same(raw,expected),'stale snapshot');
    for(const name of Object.keys(Schema.STORE_KEYS)){
     const s=t.objectStore(name);s.clear();
     for(const [k,v] of staged[name]){if(name==='settings')s.add(v,k);else s.add(v)}
    }
    t.objectStore('settings').add(idx,INDEX);
    const a=t.objectStore(STORE);for(const r of merged)if(!local.archives.some(x=>x.id===r.id))a.add(r,r.id);
    if(inject){reason=Error('abort merge injected');t.abort()}
   }catch(e){reason=e;t.abort()}});
   try{await p}catch(e){throw reason||e}
  }finally{db.close()}
 };
 return {entries,archive,readRaw,withoutArchive,buildWire,upgrade,add,exportWire,validateWire,assertReadonly,corruptForTest,commitMerge};
}
