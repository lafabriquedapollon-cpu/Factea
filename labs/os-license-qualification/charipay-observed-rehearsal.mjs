import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';
import {labCatalogueAnchor} from './billing-catalogue.mjs';
import {createLabBillingOrder,signLabBillingEvent,labBillingGenesis} from './billing-events.mjs';
import {LabBillingJournal} from './billing-journal.mjs';
import {LabLicenseAuthority,verifyLabLease,evaluateLeasedLabUsage,LAB_LEASE_MS} from './lease.mjs';
import {labLicenseKeyId,verifyLabLicense} from './license.mjs';
import {LabPaidLicenseBridge} from './paid-license-bridge.mjs';
const free=['commercial','contacts','finance','agenda'],future=['documents','automations'],premium=OS_MODULE_IDS.filter(x=>!free.includes(x)&&!future.includes(x));
const catalogue={version:1,revision:1,currency:'MAD',modules:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,future.includes(m)?'UNAVAILABLE':free.includes(m)?'FREE':'PREMIUM'])),trial:{days:30,modules:premium},offers:[...premium.map(m=>({id:m,kind:'MODULE',modules:[m],monthlyMinor:100,annualMinor:1000})),{id:'lab-pack-craft',kind:'PACK',modules:['projects','stock'],monthlyMinor:150,annualMinor:1500}]};
const anchor=labCatalogueAnchor(catalogue),start=Date.parse('2026-12-13T00:00:00Z'),next=Date.parse('2027-01-13T00:00:00Z'),end=Date.parse('2027-02-13T00:00:00Z');
function fixture(t,{labEvidence}={}){
 const bd=mkdtempSync(join(tmpdir(),'factea-billing-journal-')),ad=mkdtempSync(join(tmpdir(),'factea-license-authority-'));
 const provider=generateKeyPairSync('ed25519'),issuer=generateKeyPairSync('ed25519'),lease=generateKeyPairSync('ed25519'),subjectId=randomUUID(),subscriptionId=randomUUID(),installationId=randomUUID(),licenseId=randomUUID();
 const selectedCatalogue=labEvidence?{...catalogue,offers:catalogue.offers.map(o=>o.id==='lab-pack-craft'?{...o,monthlyMinor:14990}:o)}:catalogue;
 const selectedAnchor=labEvidence?labCatalogueAnchor(selectedCatalogue):anchor;
 const orders=[[start,next],[next,end]].map(([startsAt,endsAt],i)=>createLabBillingOrder({catalogue:selectedCatalogue,anchor:selectedAnchor,subjectId,subscriptionId,orderId:i===0&&labEvidence?labEvidence.orderId:randomUUID(),offerId:'lab-pack-craft',period:'MONTH',startsAt,endsAt}));
 let now=start,b=labBillingGenesis(orders,provider.publicKey);
 const billingOpts={directory:bd,orders,publicKey:provider.publicKey};
 const authorityOpts={directory:ad,subjectId,installationId,leasePrivateKey:lease.privateKey,leasePublicKey:lease.publicKey,clock:()=>now};
 let billing=new LabBillingJournal({...billingOpts,create:true,approvedCheckpoint:b}),authority=new LabLicenseAuthority({...authorityOpts,create:true}),a=authority.checkpointFromHarness();
 const options=()=>({billing,authority,subjectId,subscriptionId,installationId,licenseId,providerKeyId:labLicenseKeyId(provider.publicKey),leasePublicKey:lease.publicKey,licensePrivateKey:issuer.privateKey,licensePublicKey:issuer.publicKey,clock:()=>now});
 let bridge=new LabPaidLicenseBridge(options());
 const ring=new Map([[labLicenseKeyId(issuer.publicKey),issuer.publicKey]]);
 t.after(()=>{billing.close();authority.close();rmSync(bd,{recursive:true,force:true});rmSync(ad,{recursive:true,force:true})});
 const event=(kind,i=0,patch={})=>({version:1,eventId:randomUUID(),subjectId,subscriptionId,orderId:orders[i].orderId,transactionId:randomUUID(),sequence:b.sequence+1,occurredAt:now,kind,currency:'MAD',amountMinor:kind==='PAYMENT_CONFIRMED'||kind==='FULL_REFUND'?(labEvidence?14990:150):0,quoteDigest:orders[i].digest,...patch});
 const append=e=>{const r=billing.append(b,signLabBillingEvent(provider.privateKey,e));b=r.checkpoint;return r};
 const sync=(receipt=false)=>{const r=receipt?bridge.receipt(b,a):bridge.reconcile(b,a);a=r.checkpoint;return r};
 const usage=(r,module,wallNow=now,action='USE_MODULE')=>{
  const v=verifyLabLicense(r.licenseWire,{approvedKeyRing:ring,installationId});
  const l=verifyLabLease(r.leaseWire,{publicKey:lease.publicKey,subjectId,installationId,licenseDigest:v.digest});
  return evaluateLeasedLabUsage({request:{module,action,approvedCatalogue:Object.fromEntries(OS_MODULE_IDS.map(m=>[m,free.includes(m)?'FREE':'PREMIUM']))},licenseWire:r.licenseWire,approvedKeyRing:ring,leaseWire:r.leaseWire,leasePublicKey:lease.publicKey,subjectId,installationId,approvedReceipt:{counter:l.claims.counter,digest:l.digest},clock:{wallNow,highWater:l.claims.serverTime,elapsedSinceReceipt:0}});
 };
 return {options,keys:{provider,issuer,lease},ring,installationId,event,append,sync,usage,now:n=>now=n,cp:()=>({b,a}),bridge:()=>bridge,authority:()=>authority,billing:()=>billing,
 reopen:()=>{billing.close();authority.close();billing=new LabBillingJournal({...billingOpts,approvedCheckpoint:b});authority=new LabLicenseAuthority({...authorityOpts,approvedCheckpoint:a});bridge=new LabPaidLicenseBridge(options())}};
}

 // Retrospective LAB reconstruction only, not actual payment timing or commercial entitlement.
 export function rehearseObservedRefund(e){
  if(e?.mode!=='LAB_OBSERVATION_ONLY'||e.amountMinor!==14990||e.currency!=='MAD')throw Error('LAB_EVIDENCE_REQUIRED');
  const cleanups=[];
  try{
   const f=fixture({after:fn=>cleanups.push(fn)},{labEvidence:e});
   const paid=f.event('PAYMENT_CONFIRMED',0,{eventId:e.paymentEventId,transactionId:e.transactionId,amountMinor:e.amountMinor});
   f.append(paid);
   const receipt=f.sync(true);assert.equal(receipt.kind,'RECEIPT');assert.equal(f.usage(receipt,'stock').allowed,true);
   f.now(start+1000);
   const refund=f.event('FULL_REFUND',0,{eventId:e.refundEventId,transactionId:e.transactionId,amountMinor:e.amountMinor});
   f.append(refund);
   // Crash window: billing committed but authority has not yet reconciled.
   // Restart using the independently retained harness checkpoints, never auto-approve DB state.
   f.reopen();
   const denied=f.sync(true);assert.equal(denied.kind,'REVOKED');assert.equal(denied.leaseWire,null);
   const cp=f.cp();assert.equal(f.append(refund).kind,'ALREADY_APPLIED');assert.deepEqual(f.cp().b,cp.b);
   f.reopen();assert.equal(f.sync(true).kind,'REVOKED');
   assert.equal(f.usage(receipt,'stock',start+LAB_LEASE_MS).allowed,false);
   assert.equal(f.usage(receipt,'stock',start+LAB_LEASE_MS,'EXPORT_EXISTING').allowed,true);
   return Object.freeze({mode:'RETROSPECTIVE_LAB_ONLY',paid:true,refund:true,revoked:true,restartBeforeReconcile:true,replay:true,restartAfterReconcile:true,offlineExpiry:true,exportPreserved:true});
  }finally{for(const cleanup of cleanups.reverse())cleanup();}
 }
