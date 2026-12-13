import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {labCatalogueAnchor} from '../labs/os-license-qualification/billing-catalogue.mjs';
import {createLabBillingOrder,signLabBillingEvent,labBillingGenesis,appendLabBillingEvent} from '../labs/os-license-qualification/billing-events.mjs';
import {LabBillingJournal} from '../labs/os-license-qualification/billing-journal.mjs';
const free=['commercial','contacts','finance','agenda'],future=['documents','automations'],premium=OS_MODULE_IDS.filter(x=>!free.includes(x)&&!future.includes(x));
const catalogue={version:1,revision:1,currency:'MAD',modules:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,future.includes(m)?'UNAVAILABLE':free.includes(m)?'FREE':'PREMIUM'])),trial:{days:30,modules:premium},offers:[...premium.map(m=>({id:m,kind:'MODULE',modules:[m],monthlyMinor:100,annualMinor:1000})),{id:'lab-pack-craft',kind:'PACK',modules:['projects','stock'],monthlyMinor:150,annualMinor:1500}]};
const anchor=labCatalogueAnchor(catalogue),start=Date.parse('2026-12-13T00:00:00Z'),next=Date.parse('2027-01-13T00:00:00Z'),end=Date.parse('2027-02-13T00:00:00Z');
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-billing-journal-')),keys=generateKeyPairSync('ed25519'),subjectId=randomUUID(),subscriptionId=randomUUID();
 const orders=[[start,next],[next,end]].map(([startsAt,endsAt])=>createLabBillingOrder({catalogue,anchor,subjectId,subscriptionId,orderId:randomUUID(),offerId:'lab-pack-craft',period:'MONTH',startsAt,endsAt}));
 const genesis=labBillingGenesis(orders,keys.publicKey),options={directory,orders,publicKey:keys.publicKey};
 const instances=new Set();
 const open=(approvedCheckpoint=genesis,create=false,patch={})=>{const j=new LabBillingJournal({...options,approvedCheckpoint,create,...patch});instances.add(j);return j};
 const close=j=>{j.close();instances.delete(j)};
 t.after(()=>{for(const j of instances)j.close();rmSync(directory,{recursive:true,force:true})});
 const event=(kind,sequence,i=0,patch={})=>({version:1,eventId:randomUUID(),subjectId,subscriptionId,orderId:orders[i].orderId,transactionId:randomUUID(),sequence,occurredAt:orders[i].startsAt,kind,currency:'MAD',amountMinor:kind==='PAYMENT_CONFIRMED'||kind==='FULL_REFUND'?150:0,quoteDigest:orders[i].digest,...patch});
 return {directory,keys,orders,genesis,options,open,close,event,wire:e=>signLabBillingEvent(keys.privateKey,e)};
}
test('durable payment and renewal survive reopen; exact retry does not append',t=>{
 const f=fixture(t),j=f.open(f.genesis,true),w=f.wire(f.event('PAYMENT_CONFIRMED',1)),r=j.append(f.genesis,w);
 assert.equal(r.kind,'APPENDED');assert.deepEqual(j.storageFromHarness(),{synchronous:2,integrity:'ok',events:1});f.close(j);
 const k=f.open(r.checkpoint);assert.equal(k.inspect(r.checkpoint,start).paidCoverage.orderId,f.orders[0].orderId);
 assert.equal(k.append(r.checkpoint,w).kind,'ALREADY_APPLIED');assert.equal(k.inspect(r.checkpoint,next).paidCoverage,null);
 const q=k.append(r.checkpoint,f.wire(f.event('PAYMENT_CONFIRMED',2,1)));assert.equal(k.inspect(q.checkpoint,next).paidCoverage.orderId,f.orders[1].orderId);
});
test('two independent connections enforce CAS; stale checkpoint cannot add or grant',t=>{
 const f=fixture(t),a=f.open(f.genesis,true),b=f.open(),w=f.wire(f.event('PAYMENT_CONFIRMED',1)),r=a.append(f.genesis,w);
 assert.throws(()=>b.append(f.genesis,w));assert.throws(()=>b.inspect(f.genesis,start));assert.throws(()=>b.append(r.checkpoint,f.wire(f.event('PAYMENT_CONFIRMED',1))));
 assert.deepEqual(b.checkpointFromHarness(),r.checkpoint);assert.equal(b.append(r.checkpoint,w).kind,'ALREADY_APPLIED');
});
test('fault after SQL insert rolls back and exact retry can commit after reopen',t=>{
 const f=fixture(t),j=f.open(f.genesis,true,{faultFromHarness:phase=>{assert.equal(phase,'after-insert-before-commit');throw Error('injected failure')}});
 const w=f.wire(f.event('PAYMENT_CONFIRMED',1));assert.throws(()=>j.append(f.genesis,w),/injected failure/);
 assert.deepEqual(j.checkpointFromHarness(),f.genesis);assert.equal(j.storageFromHarness().events,0);f.close(j);
 const k=f.open();assert.equal(k.inspect(f.genesis,start).paidCoverage,null);assert.equal(k.append(f.genesis,w).kind,'APPENDED');
});
test('lost ACK reconciliation requires independently computed committed checkpoint',t=>{
 const f=fixture(t),j=f.open(f.genesis,true),w=f.wire(f.event('PAYMENT_CONFIRMED',1));
 const expected=appendLabBillingEvent({orders:f.orders,journal:[],publicKey:f.keys.publicKey,approved:f.genesis,raw:w}).checkpoint;
 j.append(f.genesis,w);f.close(j);
 assert.throws(()=>f.open(f.genesis));const k=f.open(expected);assert.equal(k.append(expected,w).kind,'ALREADY_APPLIED');assert.equal(k.storageFromHarness().events,1);
});
test('refund and cancellation survive reopen without resurrection',t=>{
 const f=fixture(t),j=f.open(f.genesis,true),p=f.event('PAYMENT_CONFIRMED',1),a=j.append(f.genesis,f.wire(p));
 const b=j.append(a.checkpoint,f.wire(f.event('CANCEL_RENEWAL',2,0,{transactionId:p.transactionId,occurredAt:start+1})));
 const c=j.append(b.checkpoint,f.wire(f.event('FULL_REFUND',3,0,{transactionId:p.transactionId,occurredAt:start+2})));f.close(j);
 const k=f.open(c.checkpoint);assert.equal(k.inspect(c.checkpoint,start+2).paidCoverage,null);assert.equal(k.inspect(c.checkpoint,start+2).cancelled,true);
 assert.throws(()=>k.append(c.checkpoint,f.wire(f.event('PAYMENT_CONFIRMED',4,1))));
});
test('restored old DB rejected with current witness, wrong key or altered scope refused',t=>{
 const f=fixture(t),j=f.open(f.genesis,true),path=join(f.directory,'billing.sqlite');f.close(j);const before=readFileSync(path);
 const k=f.open(),r=k.append(f.genesis,f.wire(f.event('PAYMENT_CONFIRMED',1)));f.close(k);
 assert.throws(()=>f.open(r.checkpoint,false,{publicKey:generateKeyPairSync('ed25519').publicKey}));
 assert.throws(()=>f.open(r.checkpoint,false,{orders:[...f.orders].reverse()}));
 writeFileSync(path,before);assert.throws(()=>f.open(r.checkpoint));
 const old=f.open();assert.equal(old.inspect(f.genesis,start).paidCoverage,null);
});
test('append-only SQL guards and exact schema prevent edited journal admission',t=>{
 const f=fixture(t),j=f.open(f.genesis,true),r=j.append(f.genesis,f.wire(f.event('PAYMENT_CONFIRMED',1)));f.close(j);
 const db=new DatabaseSync(join(f.directory,'billing.sqlite'));try{
  assert.throws(()=>db.exec('DELETE FROM events'));assert.throws(()=>db.exec("UPDATE events SET wire=x'00'"));assert.throws(()=>db.exec("UPDATE scope SET genesis='{}'"));assert.throws(()=>db.exec("INSERT INTO events VALUES(3,x'00')"));
  db.exec("DROP TRIGGER events_no_update; UPDATE events SET wire=x'00'");
 }finally{db.close()}
 assert.throws(()=>f.open(r.checkpoint));
});
