import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {labCatalogueAnchor} from '../labs/os-license-qualification/billing-catalogue.mjs';
import {createLabBillingOrder,signLabBillingEvent,labBillingGenesis} from '../labs/os-license-qualification/billing-events.mjs';
import {LabBillingJournal} from '../labs/os-license-qualification/billing-journal.mjs';
import {LabLicenseAuthority,verifyLabLease,evaluateLeasedLabUsage,LAB_LEASE_MS} from '../labs/os-license-qualification/lease.mjs';
import {labLicenseKeyId,verifyLabLicense} from '../labs/os-license-qualification/license.mjs';
import {LabPaidLicenseBridge} from '../labs/os-license-qualification/paid-license-bridge.mjs';
const free=['commercial','contacts','finance','agenda'],future=['documents','automations'],premium=OS_MODULE_IDS.filter(x=>!free.includes(x)&&!future.includes(x));
const catalogue={version:1,revision:1,currency:'MAD',modules:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,future.includes(m)?'UNAVAILABLE':free.includes(m)?'FREE':'PREMIUM'])),trial:{days:30,modules:premium},offers:[...premium.map(m=>({id:m,kind:'MODULE',modules:[m],monthlyMinor:100,annualMinor:1000})),{id:'lab-pack-craft',kind:'PACK',modules:['projects','stock'],monthlyMinor:150,annualMinor:1500}]};
const anchor=labCatalogueAnchor(catalogue),start=Date.parse('2026-12-13T00:00:00Z'),next=Date.parse('2027-01-13T00:00:00Z'),end=Date.parse('2027-02-13T00:00:00Z');
function fixture(t,{labEvidence}={}){
 const bd=mkdtempSync(join(tmpdir(),'factea-billing-journal-')),ad=mkdtempSync(join(tmpdir(),'factea-license-authority-'));
 const provider=generateKeyPairSync('ed25519'),issuer=generateKeyPairSync('ed25519'),lease=generateKeyPairSync('ed25519'),subjectId=randomUUID(),subscriptionId=randomUUID(),installationId=randomUUID(),licenseId=randomUUID();
 const selectedCatalogue=labEvidence?{...catalogue,offers:catalogue.offers.map(o=>o.id==='lab-pack-craft'?{...o,monthlyMinor:14990}:o)}:catalogue;
 const selectedAnchor=labEvidence?labCatalogueAnchor(selectedCatalogue):anchor;
 const orders=[[start,next],[next,end]].map(([startsAt,endsAt],i)=>createLabBillingOrder({catalogue:selectedCatalogue,anchor:selectedAnchor,subjectId,subscriptionId,orderId:i===0&&labEvidence?labEvidence.orderId:randomUUID(),offerId:'lab-pack-craft',period:'MONTH',startsAt,endsAt}));
 let now=start,b=labBillingGenesis(orders,provider.publicKey);const signedJournal=[];
 const billingOpts={directory:bd,orders,publicKey:provider.publicKey};
 const authorityOpts={directory:ad,subjectId,installationId,leasePrivateKey:lease.privateKey,leasePublicKey:lease.publicKey,clock:()=>now};
 let billing=new LabBillingJournal({...billingOpts,create:true,approvedCheckpoint:b}),authority=new LabLicenseAuthority({...authorityOpts,create:true}),a=authority.checkpointFromHarness();
 const options=()=>({billing,authority,subjectId,subscriptionId,installationId,licenseId,providerKeyId:labLicenseKeyId(provider.publicKey),leasePublicKey:lease.publicKey,licensePrivateKey:issuer.privateKey,licensePublicKey:issuer.publicKey,clock:()=>now});
 let bridge=new LabPaidLicenseBridge(options());
 const ring=new Map([[labLicenseKeyId(issuer.publicKey),issuer.publicKey]]);
 t.after(()=>{billing.close();authority.close();rmSync(bd,{recursive:true,force:true});rmSync(ad,{recursive:true,force:true})});
 const event=(kind,i=0,patch={})=>({version:1,eventId:randomUUID(),subjectId,subscriptionId,orderId:orders[i].orderId,transactionId:randomUUID(),sequence:b.sequence+1,occurredAt:now,kind,currency:'MAD',amountMinor:kind==='PAYMENT_CONFIRMED'||kind==='FULL_REFUND'?(labEvidence?14990:150):0,quoteDigest:orders[i].digest,...patch});
 const append=e=>{const raw=signLabBillingEvent(provider.privateKey,e),r=billing.append(b,raw);if(r.kind==='APPENDED')signedJournal.push(raw);b=r.checkpoint;return r};
 const sync=(receipt=false)=>{const r=receipt?bridge.receipt(b,a):bridge.reconcile(b,a);a=r.checkpoint;return r};
 const usage=(r,module,wallNow=now,action='USE_MODULE')=>{
  const v=verifyLabLicense(r.licenseWire,{approvedKeyRing:ring,installationId});
  const l=verifyLabLease(r.leaseWire,{publicKey:lease.publicKey,subjectId,installationId,licenseDigest:v.digest});
  return evaluateLeasedLabUsage({request:{module,action,approvedCatalogue:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,free.includes(m)?'FREE':'PREMIUM']))},licenseWire:r.licenseWire,approvedKeyRing:ring,leaseWire:r.leaseWire,leasePublicKey:lease.publicKey,subjectId,installationId,approvedReceipt:{counter:l.claims.counter,digest:l.digest},clock:{wallNow,highWater:l.claims.serverTime,elapsedSinceReceipt:0}});
 };
 return {options,billingOpts,authorityOpts,signedJournal,keys:{provider,issuer,lease},ring,installationId,event,append,sync,usage,now:n=>now=n,cp:()=>({b,a}),bridge:()=>bridge,authority:()=>authority,billing:()=>billing,
 reopen:()=>{billing.close();authority.close();billing=new LabBillingJournal({...billingOpts,approvedCheckpoint:b});authority=new LabLicenseAuthority({...authorityOpts,approvedCheckpoint:a});bridge=new LabPaidLicenseBridge(options())}};
}
test('no payment and failed payment cannot issue a licence or receipt',t=>{
 const f=fixture(t),before=f.cp().a;
 assert.equal(f.sync(true).kind,'NO_PAID_COVERAGE');f.append(f.event('PAYMENT_FAILED'));
 assert.equal(f.sync(true).licenseWire,null);assert.deepEqual(f.cp().a,before);
});
test('exact paid pack produces only its modules and bounded receipt; retry preserves revision',t=>{
 const f=fixture(t);f.append(f.event('PAYMENT_CONFIRMED'));const r=f.sync(true);
 assert.equal(r.kind,'RECEIPT');const v=verifyLabLicense(r.licenseWire,{approvedKeyRing:f.ring,installationId:f.installationId});
 assert.equal(v.claims.revision,1);assert.deepEqual(v.claims.modules,['projects','stock']);assert.equal(v.claims.expiresAt,next);
 assert.equal(f.usage(r,'stock').allowed,true);assert.equal(f.usage(r,'assistant').allowed,false);assert.equal(f.usage(r,'commercial').allowed,true);
 const previous=f.cp().a;assert.equal(f.sync().kind,'ALREADY_CURRENT');assert.deepEqual(f.cp().a,previous);
 assert.equal(f.usage(r,'stock',start+LAB_LEASE_MS).allowed,false);
});
test('renewal after expiry requires payment; durable restart preserves exact signed chain',t=>{
 const f=fixture(t);f.append(f.event('PAYMENT_CONFIRMED'));const one=f.sync(true);f.now(next);
 assert.equal(f.sync(true).kind,'NO_PAID_COVERAGE');f.append(f.event('PAYMENT_CONFIRMED',1));const two=f.sync(true);
 const c=verifyLabLicense(two.licenseWire,{approvedKeyRing:f.ring,installationId:f.installationId}).claims;
 assert.equal(c.revision,2);assert.equal(c.expiresAt,end);assert.equal(f.usage(two,'stock').allowed,true);assert.equal(f.usage(one,'stock',next).allowed,false);
 f.reopen();const r=f.sync();assert.equal(r.kind,'ALREADY_CURRENT');assert.deepEqual(r.licenseWire,two.licenseWire);
});
test('late payment starts grant at trusted issuance time, not earlier',t=>{
 const f=fixture(t);f.now(start+1000);f.append(f.event('PAYMENT_CONFIRMED'));const r=f.sync(true);
 const c=verifyLabLicense(r.licenseWire,{approvedKeyRing:f.ring,installationId:f.installationId}).claims;
 assert.equal(c.startsAt,start+1000);assert.equal(c.issuedAt,start+1000);
});
test('cancellation preserves paid period; refund revokes and blocks new receipts; old offline receipt bounded',t=>{
 const f=fixture(t),p=f.event('PAYMENT_CONFIRMED');f.append(p);const old=f.sync(true);f.now(start+1000);
 f.append(f.event('CANCEL_RENEWAL',0,{transactionId:p.transactionId}));assert.equal(f.sync(true).kind,'RECEIPT');
 f.now(start+2000);f.append(f.event('FULL_REFUND',0,{transactionId:p.transactionId}));const denied=f.sync(true);
 assert.equal(denied.kind,'REVOKED');assert.equal(denied.leaseWire,null);assert.equal(denied.checkpoint.revoked,true);
 assert.equal(f.usage(old,'stock',start+2000).allowed,true);assert.equal(f.usage(old,'stock',start+LAB_LEASE_MS).allowed,false);
 assert.equal(f.usage(old,'stock',start+LAB_LEASE_MS,'EXPORT_EXISTING').allowed,true);
 f.reopen();assert.equal(f.sync(true).kind,'REVOKED');
});
test('stale billing or authority witness, wrong identity and non-distinct keys denied',t=>{
 const f=fixture(t),before=f.cp();f.append(f.event('PAYMENT_CONFIRMED'));assert.throws(()=>f.bridge().receipt(before.b,before.a));
 f.sync(true);const after=f.cp();assert.throws(()=>f.bridge().receipt(after.b,before.a));
 for(const patch of [{subjectId:randomUUID()},{subscriptionId:randomUUID()},{installationId:randomUUID()},{providerKeyId:'0'.repeat(64)},{leasePublicKey:generateKeyPairSync('ed25519').publicKey}]){
  const wrong=new LabPaidLicenseBridge({...f.options(),...patch});assert.throws(()=>wrong.receipt(after.b,after.a));
 }
 assert.throws(()=>new LabPaidLicenseBridge({...f.options(),leasePublicKey:f.keys.issuer.publicKey}));
 assert.deepEqual(f.authority().checkpointFromHarness(),after.a);
});
test('refunded active period never silently resurrects a terminally revoked chain',t=>{
 const f=fixture(t),p=f.event('PAYMENT_CONFIRMED');f.append(p);f.sync();f.now(start+1000);f.append(f.event('FULL_REFUND',0,{transactionId:p.transactionId}));assert.equal(f.sync().kind,'REVOKED');
 f.now(next);f.append(f.event('PAYMENT_CONFIRMED',1));assert.equal(f.sync(true).kind,'REVOKED');
});

import {correlateSandboxRefund} from '../labs/os-license-qualification/charipay-billing-evidence.mjs';
import {LAB_LINK,LAB_REFUND_REFERENCE} from '../labs/os-license-qualification/charipay-refund-intent.mjs';
test('E3l correlated provider fixture maps to signed lab refund, denies receipts after restart',t=>{
 const e=correlateSandboxRefund({operationId:42,externalReference:LAB_LINK,status:'SUCCESS',type:'PAYMENT',currency:'MAD',amount:149.9},{refundId:'synthetic-refund',refundReference:LAB_REFUND_REFERENCE,originalOperationId:42,refundAmount:149.9,currency:'MAD',status:'SUCCESS'});
 const f=fixture(t,{labEvidence:e});
 // Retrospective simulation only: no actual provider transaction grants a license.
 const paid=f.event('PAYMENT_CONFIRMED',0,{eventId:e.paymentEventId,transactionId:e.transactionId,amountMinor:e.amountMinor});
 f.append(paid);const old=f.sync(true);assert.equal(old.kind,'RECEIPT');
 f.now(start+1000);const refunded=f.event('FULL_REFUND',0,{eventId:e.refundEventId,transactionId:e.transactionId,amountMinor:e.amountMinor});
 f.append(refunded);
 const denied=f.sync(true);assert.equal(denied.kind,'REVOKED');assert.equal(denied.leaseWire,null);
 const cp=f.cp();assert.equal(f.append(refunded).kind,'ALREADY_APPLIED');assert.deepEqual(f.cp().b,cp.b);
 f.reopen();assert.equal(f.sync(true).kind,'REVOKED');assert.equal(f.usage(old,'stock',start+LAB_LEASE_MS).allowed,false);
});

import {prepareLabRefundRecovery,recoverLabRefundFromHarness} from '../labs/os-license-qualification/lab-refund-recovery.mjs';
function recoveryCase(t){
 const f=fixture(t),paid=f.event('PAYMENT_CONFIRMED');f.append(paid);const receipt=f.sync(true);
 const now=start+1000;f.now(now);
 const refund=f.event('FULL_REFUND',0,{transactionId:paid.transactionId});
 const raw=signLabBillingEvent(f.keys.provider.privateKey,refund),{b:approvedBilling,a:approvedAuthority}=f.cp();
 const input={orders:f.billingOpts.orders,journal:f.signedJournal.map(w=>Buffer.from(w)),publicKey:f.keys.provider.publicKey,approvedBilling,approvedAuthority,raw,now};
 const plan=prepareLabRefundRecovery(input);
 // Simulate an independently retained PREPARED witness (not a production witness service).
 const dir=mkdtempSync(join(tmpdir(),'factea-refund-witness-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'prepared.json');writeFileSync(path,JSON.stringify({approvedBilling,approvedAuthority,journal:input.journal.map(w=>w.toString('hex')),raw:raw.toString('hex'),now}),{flag:'wx',mode:0o600,flush:true});
 const recover=()=>{
  const w=JSON.parse(readFileSync(path,'utf8'));
  return recoverLabRefundFromHarness({billingOptions:f.billingOpts,authorityOptions:f.authorityOpts,bridgeOptions:f.options(),journal:w.journal.map(x=>Buffer.from(x,'hex')),approvedBilling:w.approvedBilling,approvedAuthority:w.approvedAuthority,raw:Buffer.from(w.raw,'hex'),now:w.now});
 };
 return {f,receipt,refund,raw,input,plan,recover};
}
test('E3n prepared refund without commit recovers once, never issues receipt',t=>{
 const {f,plan,recover}=recoveryCase(t);
 const r=recover();assert.equal(r.billingAlreadyCommitted,false);assert.equal(r.authorityAlreadyCommitted,false);
 assert.deepEqual(r.billingCheckpoint,plan.afterBilling);assert.deepEqual(r.authorityCheckpoint,plan.afterAuthority);
 assert.throws(()=>f.bridge().receipt(f.cp().b,f.cp().a));
 const again=recover();assert.equal(again.billingAlreadyCommitted,true);assert.equal(again.authorityAlreadyCommitted,true);
 assert.deepEqual(again.authorityCheckpoint,plan.afterAuthority);
});
test('E3n billing ACK lost after commit: exact prepared witness revokes without duplicate append',t=>{
 const {f,raw,plan,recover}=recoveryCase(t);
 f.billing().append(f.cp().b,raw); // deliberately discard ACK
 assert.throws(()=>f.bridge().receipt(f.cp().b,f.cp().a));
 const r=recover();assert.equal(r.billingAlreadyCommitted,true);assert.equal(r.authorityAlreadyCommitted,false);
 assert.deepEqual(r.billingCheckpoint,plan.afterBilling);assert.deepEqual(r.authorityCheckpoint,plan.afterAuthority);
 assert.equal(f.billing().storageFromHarness().events,2);
});
test('E3n authority ACK lost after revoke: same counter, no resurrection',t=>{
 const {f,raw,plan,recover,receipt}=recoveryCase(t);
 f.billing().append(f.cp().b,raw);
 f.bridge().reconcile(plan.afterBilling,f.cp().a); // deliberately discard ACK
 const r=recover();assert.equal(r.billingAlreadyCommitted,true);assert.equal(r.authorityAlreadyCommitted,true);
 assert.deepEqual(r.authorityCheckpoint,plan.afterAuthority);
 assert.equal(f.usage(receipt,'stock',start+LAB_LEASE_MS).allowed,false);
 assert.equal(f.usage(receipt,'stock',start+LAB_LEASE_MS,'EXPORT_EXISTING').allowed,true);
 assert.equal(f.bridge().receipt(plan.afterBilling,plan.afterAuthority).kind,'REVOKED');
});
test('E3n tampered or unrelated prepared transition and impossible ordered pair fail closed',t=>{
 const {f,input,plan,recover}=recoveryCase(t);
 const tampered=Buffer.from(input.raw);tampered[tampered.length-1]^=1;
 assert.throws(()=>prepareLabRefundRecovery({...input,raw:tampered}));
 assert.throws(()=>prepareLabRefundRecovery({...input,approvedAuthority:{...input.approvedAuthority,subjectId:randomUUID()}}));
 const cancel=signLabBillingEvent(f.keys.provider.privateKey,{...f.event('CANCEL_RENEWAL'),transactionId:JSON.parse(input.raw.toString()).event.transactionId});
 assert.throws(()=>prepareLabRefundRecovery({...input,raw:cancel}));
 f.authority().revokeFromHarness(f.cp().a); // authority ahead of uncommitted refund
 assert.throws(()=>recover(),/LAB_REFUND_RECOVERY_REFUSED/);
 assert.equal(f.billing().storageFromHarness().events,1);
});
