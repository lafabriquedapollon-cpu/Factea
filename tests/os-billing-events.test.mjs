import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {labCatalogueAnchor} from '../labs/os-license-qualification/billing-catalogue.mjs';
import {createLabBillingOrder,signLabBillingEvent,labBillingGenesis,appendLabBillingEvent,inspectLabBilling} from '../labs/os-license-qualification/billing-events.mjs';
const free=['commercial','contacts','finance','agenda'],future=['documents','automations'],premium=OS_MODULE_IDS.filter(x=>!free.includes(x)&&!future.includes(x));
const catalogue={version:1,revision:1,currency:'MAD',modules:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,future.includes(m)?'UNAVAILABLE':free.includes(m)?'FREE':'PREMIUM'])),trial:{days:30,modules:premium},offers:[...premium.map(m=>({id:m,kind:'MODULE',modules:[m],monthlyMinor:100,annualMinor:1000})),{id:'lab-pack-craft',kind:'PACK',modules:['projects','stock'],monthlyMinor:150,annualMinor:1500}]};
const anchor=labCatalogueAnchor(catalogue),start=Date.parse('2026-12-13T00:00:00Z'),next=Date.parse('2027-01-13T00:00:00Z'),end=Date.parse('2027-02-13T00:00:00Z');
function fixture(){
 const keys=generateKeyPairSync('ed25519'),subjectId=randomUUID(),subscriptionId=randomUUID();
 const orders=[[start,next],[next,end]].map(([startsAt,endsAt])=>createLabBillingOrder({catalogue,anchor,subjectId,subscriptionId,orderId:randomUUID(),offerId:'lab-pack-craft',period:'MONTH',startsAt,endsAt}));
 let approved=labBillingGenesis(orders,keys.publicKey),journal=[];
 const args=()=>({orders,journal,publicKey:keys.publicKey,approved});
 const event=(kind,i=0,patch={})=>({version:1,eventId:randomUUID(),subjectId,subscriptionId,orderId:orders[i].orderId,transactionId:randomUUID(),sequence:approved.sequence+1,occurredAt:orders[i].startsAt,kind,currency:'MAD',amountMinor:kind==='PAYMENT_CONFIRMED'||kind==='FULL_REFUND'?150:0,quoteDigest:orders[i].digest,...patch});
 const wire=(e)=>signLabBillingEvent(keys.privateKey,e);
 const append=raw=>{const r=appendLabBillingEvent({...args(),raw});if(r.kind==='APPENDED')journal.push(raw);approved=r.checkpoint;return r};
 return {keys,orders,args,event,wire,append,inspect:now=>inspectLabBilling({...args(),now})};
}
test('checkout quote and failed payment never grant paid coverage; authenticated exact settlement does',()=>{
 const f=fixture();assert.equal(f.inspect(start).paidCoverage,null);
 const failed=f.event('PAYMENT_FAILED');f.append(f.wire(failed));assert.equal(f.inspect(start).paidCoverage,null);
 const paid=f.event('PAYMENT_CONFIRMED');f.append(f.wire(paid));assert.deepEqual(f.inspect(start).paidCoverage,{orderId:f.orders[0].orderId,startsAt:start,endsAt:next,modules:['projects','stock']});
 assert.equal(f.inspect(next).paidCoverage,null);assert.equal(f.inspect(next).mode,'LAB_ONLY');
});
test('renewal requires new exact payment and expiry is exclusive',()=>{
 const f=fixture();f.append(f.wire(f.event('PAYMENT_CONFIRMED')));
 assert.equal(f.inspect(next).paidCoverage,null);
 f.append(f.wire(f.event('PAYMENT_FAILED',1)));assert.equal(f.inspect(next).paidCoverage,null);
 f.append(f.wire(f.event('PAYMENT_CONFIRMED',1)));assert.equal(f.inspect(next).paidCoverage.orderId,f.orders[1].orderId);assert.equal(f.inspect(end).paidCoverage,null);
});
test('cancellation preserves paid period and refuses future renewals',()=>{
 const f=fixture(),paid=f.event('PAYMENT_CONFIRMED');f.append(f.wire(paid));
 f.append(f.wire(f.event('CANCEL_RENEWAL',0,{transactionId:paid.transactionId,occurredAt:start+1})));
 assert.equal(f.inspect(start+1).cancelled,true);assert.ok(f.inspect(next-1).paidCoverage);assert.equal(f.inspect(next).paidCoverage,null);
 assert.throws(()=>f.append(f.wire(f.event('PAYMENT_CONFIRMED',1))));
});
test('full refund revokes current paid coverage; duplicate refund no-op, new refund refused',()=>{
 const f=fixture(),p=f.event('PAYMENT_CONFIRMED');f.append(f.wire(p));
 const e=f.event('FULL_REFUND',0,{transactionId:p.transactionId,occurredAt:start+1}),w=f.wire(e);f.append(w);
 assert.equal(f.inspect(start+1).paidCoverage,null);const before=f.args().approved;assert.equal(f.append(w).kind,'ALREADY_APPLIED');assert.deepEqual(f.args().approved,before);
 assert.throws(()=>f.append(f.wire({...e,eventId:randomUUID(),sequence:3})));
});
test('out-of-order, altered duplicate, reused transaction and stale time refused',()=>{
 const f=fixture(),p=f.event('PAYMENT_CONFIRMED'),w=f.wire(p);
 assert.throws(()=>f.append(f.wire({...p,sequence:2})));f.append(w);assert.equal(f.append(w).kind,'ALREADY_APPLIED');
 assert.throws(()=>f.append(f.wire({...p,occurredAt:start+1})));
 assert.throws(()=>f.append(f.wire(f.event('PAYMENT_CONFIRMED',1,{transactionId:p.transactionId}))));
 assert.throws(()=>f.append(f.wire(f.event('FULL_REFUND',0,{transactionId:p.transactionId,occurredAt:start-1}))));
});
test('wrong signer, tamper, wrong amount, order, subject and subscription fail without state advance',()=>{
 const f=fixture(),e=f.event('PAYMENT_CONFIRMED'),original=f.args().approved,bad=Buffer.from(f.wire(e));bad[0]^=1;
 for(const raw of [bad,signLabBillingEvent(generateKeyPairSync('ed25519').privateKey,e),...[
  {amountMinor:149},{amountMinor:151},{quoteDigest:'0'.repeat(64)},{orderId:randomUUID()},{subjectId:randomUUID()},{subscriptionId:randomUUID()},{occurredAt:next}
 ].map(p=>f.wire({...e,...p}))])assert.throws(()=>f.append(raw));
 assert.deepEqual(f.args().approved,original);assert.equal(f.inspect(start).paidCoverage,null);
});
test('reconciliation validates full journal and independent exact checkpoint; no rollback',()=>{
 const f=fixture(),genesis=f.args().approved;f.append(f.wire(f.event('PAYMENT_CONFIRMED')));const a=f.args();
 assert.throws(()=>inspectLabBilling({...a,journal:[],now:start}));
 assert.throws(()=>inspectLabBilling({...a,approved:genesis,now:start}));
 assert.throws(()=>inspectLabBilling({...a,journal:[...a.journal,...a.journal],now:start}));
 assert.throws(()=>inspectLabBilling({...a,now:start-1}));
 assert.deepEqual(inspectLabBilling({...a,now:start}),f.inspect(start));
});
