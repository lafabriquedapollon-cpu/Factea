// Narrow trusted-harness recovery of an already authorized full refund, LAB only.
// External inputs (including previous signed journal and authority checkpoint) must
// be retained independently before the operation; never derive them from suspect DBs.
import {appendLabBillingEvent,inspectLabBilling} from './billing-events.mjs';
import {LabBillingJournal} from './billing-journal.mjs';
import {LabLicenseAuthority} from './lease.mjs';
import {LabPaidLicenseBridge} from './paid-license-bridge.mjs';
import {hash,uuid} from './wire.mjs';
const fail=()=>{throw Error('LAB_REFUND_RECOVERY_REFUSED')};
const same=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
const time=x=>Number.isSafeInteger(x)&&x>=0;
export function prepareLabRefundRecovery({orders,journal,publicKey,approvedBilling,approvedAuthority,raw,now}={}){
 if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>4096||!time(now)||!approvedAuthority||Object.keys(approvedAuthority).sort().join(',')!=='counter,digest,installationId,revoked,serverTime,subjectId,version'||approvedAuthority.version!==1||!uuid(approvedAuthority.subjectId)||!uuid(approvedAuthority.installationId)||!hash(approvedAuthority.digest)||approvedAuthority.revoked!==false||!time(approvedAuthority.counter)||approvedAuthority.counter<1||approvedAuthority.counter>=Number.MAX_SAFE_INTEGER||!time(approvedAuthority.serverTime)||approvedAuthority.serverTime>now||approvedAuthority.subjectId!==approvedBilling?.subjectId)fail();
 const wire=Buffer.from(raw);
 const before=inspectLabBilling({orders,journal,publicKey,approved:approvedBilling,now});
 const proposed=appendLabBillingEvent({orders,journal,publicKey,approved:approvedBilling,raw:wire});
 if(proposed.kind!=='APPENDED'||!before.paidCoverage)fail();
 const after=inspectLabBilling({orders,journal:[...journal,wire],publicKey,approved:proposed.checkpoint,now});
 const changes=before.records.filter((r,i)=>JSON.stringify(r)!==JSON.stringify(after.records[i]));
 const prior=changes[0],next=after.records.find(r=>r.orderId===prior?.orderId);
 if(changes.length!==1||prior.orderId!==before.paidCoverage.orderId||prior.status!=='PAID'||next?.status!=='REFUNDED'||next.transactionId!==prior.transactionId||after.paidCoverage!==null||before.cancelled!==after.cancelled)fail();
 return Object.freeze({beforeBilling:Object.freeze({...approvedBilling}),afterBilling:proposed.checkpoint,beforeAuthority:Object.freeze({...approvedAuthority}),afterAuthority:Object.freeze({...approvedAuthority,revoked:true,counter:approvedAuthority.counter+1,serverTime:now})});
}
// Accept only the exact before/after states of this one prepared transition.
// Never retry a provider POST, issue an active receipt, or accept an arbitrary DB checkpoint.
// A rollback to the prepared before-state is made safe by reapplying the same refund.
function openEither(open,after,before){
 try{return {db:open(after),committed:true};}
 catch{ return {db:open(before),committed:false}; }
}
export function recoverLabRefundFromHarness({billingOptions,authorityOptions,bridgeOptions,journal,approvedBilling,approvedAuthority,raw,now}={}){
 const wire=Buffer.from(raw);
 const plan=prepareLabRefundRecovery({orders:billingOptions.orders,journal,publicKey:billingOptions.publicKey,approvedBilling,approvedAuthority,raw:wire,now});
 let billing,authority;
 try{
  const b=openEither(cp=>new LabBillingJournal({...billingOptions,create:false,approvedCheckpoint:cp}),plan.afterBilling,plan.beforeBilling);
  billing=b.db;
  const a=openEither(cp=>new LabLicenseAuthority({...authorityOptions,create:false,approvedCheckpoint:cp}),plan.afterAuthority,plan.beforeAuthority);
  authority=a.db;
  if(!b.committed&&a.committed)fail(); // impossible ordered commit pair; manual review
  const applied=billing.append(b.committed?plan.afterBilling:plan.beforeBilling,wire);
  if(!same(applied.checkpoint,plan.afterBilling)||applied.kind!==(b.committed?'ALREADY_APPLIED':'APPENDED'))fail();
  const bridge=new LabPaidLicenseBridge({...bridgeOptions,billing,authority});
  if(authorityOptions.clock()!==now||bridgeOptions.clock()!==now)fail();
  const result=bridge.reconcile(plan.afterBilling,a.committed?plan.afterAuthority:plan.beforeAuthority);
  if(result.kind!=='REVOKED'||result.leaseWire!==null||!same(result.checkpoint,plan.afterAuthority))fail();
  return Object.freeze({mode:'LAB_ONLY',billingCheckpoint:plan.afterBilling,authorityCheckpoint:plan.afterAuthority,billingAlreadyCommitted:b.committed,authorityAlreadyCommitted:a.committed});
 }finally{authority?.close();billing?.close();}
}
