// Isolated IndexedDB feasibility test; never opens the FACTEA product database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import {start,append,verify,merge} from '../labs/document-presentation/revision-chain.mjs';
const engine=process.argv[2];const {chromium,webkit}=createRequire(import.meta.url)(process.env.PW_PATH);
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end('<!doctype html><title>Revision storage isolation</title>')});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await(engine==='webkit'?webkit:chromium).launch();const ctx=await browser.newContext();
const p=await ctx.newPage(),q=await ctx.newPage();await Promise.all([p.goto(origin),q.goto(origin)]);
const source={id:'demo',number:'F-2026-001',type:'FACTURE',status:'FINALIZED',date:'2026-12-03',finalizedAt:'2026-12-03T08:00:00.000Z',client:'Demo',clientAddress:'',clientIce:'',clientIfNumber:'',object:'Fournitures',globalDiscountPercent:0,dueDate:'2026-12-31',payments:[],lines:[{id:'l',designation:'Article',quantity:1,unitPriceHT:100,vatRate:20,discountPercent:0}],issuerSnapshot:{name:'Demo'}};
const req=patch=>({patch,reason:'Correction de saisie',reference:'BL-demo',distribution:'NOT_SENT_OR_ACCOUNTED',confirmed:true});
const root=start(source),a=append(root,root.sourceHash,req({date:'2026-11-30'}),'2026-12-03T09:00:00.000Z'),b=append(root,root.sourceHash,req({object:'Autre'}),'2026-12-03T09:00:00.000Z');
async function op(page,{kind,expected,next,abort=false}){
 return page.evaluate(async ({kind,expected,next,abort})=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('factea-revision-lab-only',1);r.onupgradeneeded=()=>{r.result.createObjectStore('originals');r.result.createObjectStore('revisions')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(['originals','revisions'],kind==='read'?'readonly':'readwrite'),originals=tx.objectStore('originals'),revisions=tx.objectStore('revisions');let result='stale',cause;
   tx.oncomplete=()=>resolve(result);tx.onabort=()=>cause==='injected'?resolve('aborted'):reject(tx.error??Error('abort'));
   const r=revisions.get('demo'),o=originals.get('demo');let pending=2;const done=()=>{if(--pending)return;
    if(kind==='read'){result={original:o.result,reg:r.result};return}
    if(kind==='init'){if(r.result!==undefined||o.result!==undefined)return;originals.add(next.source,'demo');revisions.add(next,'demo');result='committed';return}
    if(JSON.stringify(r.result)!==JSON.stringify(expected)||JSON.stringify(o.result)!==JSON.stringify(next.source))return;
    revisions.put(next,'demo');result='committed';
    if(abort){cause='injected';tx.abort()}
   };r.onsuccess=done;o.onsuccess=done;
  })}finally{db.close()}
 },{kind,expected,next,abort})
}
let checks=0;const pass=()=>checks++;
try{
 assert.equal(await op(p,{kind:'init',next:root}),'committed');pass();
 assert.equal(await op(q,{kind:'init',next:root}),'stale');pass();
 const race=await Promise.all([op(p,{kind:'append',expected:root,next:a}),op(q,{kind:'append',expected:root,next:b})]);assert.deepEqual(race.sort(),['committed','stale']);pass();
 const saved=await op(p,{kind:'read'});verify(saved.reg);assert.deepEqual(saved.original,source);assert.equal(saved.reg.revisions.length,1);pass();
 const next=append(saved.reg,verify(saved.reg).head,req({dueDate:'2027-01-15'}),'2026-12-03T10:00:00.000Z');
 assert.equal(await op(q,{kind:'append',expected:saved.reg,next,abort:true}),'aborted');assert.deepEqual(await op(p,{kind:'read'}),saved);pass();
 assert.equal(await op(p,{kind:'append',expected:saved.reg,next}),'committed');pass();
 await p.reload();await q.close();const reopened=await ctx.newPage();await reopened.goto(origin);const after=await op(reopened,{kind:'read'});assert.deepEqual(after.reg,next);assert.deepEqual(after.original,source);pass();
 assert.deepEqual(merge(after.reg,root),after.reg);pass();
 const fork=after.reg.revisions[0].hash===a.revisions[0].hash?b:a;assert.throws(()=>merge(after.reg,fork),/Divergent/);pass();
 const restored=JSON.parse(JSON.stringify(after.reg));assert.deepEqual(verify(restored).accountingDocument,source);assert.equal(verify(restored).canActivate,false);pass();
 assert.equal(await op(reopened,{kind:'append',expected:saved.reg,next}),'stale');pass();
 fs.mkdirSync(process.env.PROOF,{recursive:true});fs.writeFileSync(process.env.PROOF+'/revision-store-report.json',JSON.stringify({engine,checks,isolatedDatabase:true,originalUnchanged:true,concurrentWriters:1,rollback:true,restoreNoLoss:true,activation:false},null,2));
 console.log('REVISION_STORE_LAB PASS '+checks+'/11');
}finally{await ctx.close();await browser.close();server.close()}
