import {LabBillingJournal} from './billing-journal.mjs';
import {LabLicenseAuthority} from './lease.mjs';
import {issueLabLicense,verifyLabLicense,labLicenseKeyId} from './license.mjs';
import {uuid,fail,hash} from './wire.mjs';

// Isolated synchronous reconciliation only. No real provider, authentication or runtime hook.
// Trusted harness owns independent billing/authority witnesses and all private keys.
// Do not expose the underlying authority or arbitrary signing API to a client.
const time=x=>Number.isSafeInteger(x)&&x>=0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keyOK=k=>typeof k==='string'&&hash(k);
export class LabPaidLicenseBridge{
 #billing;#authority;#subject;#installation;#license;#subscription;#providerKeyId;#leaseKeyId;#private;#public;#ring;#clock;
 constructor({billing,authority,subjectId,subscriptionId,installationId,licenseId,providerKeyId,leasePublicKey,licensePrivateKey,licensePublicKey,clock}={}){
  if(!(billing instanceof LabBillingJournal)||!(authority instanceof LabLicenseAuthority)||![subjectId,subscriptionId,installationId,licenseId].every(uuid)||typeof clock!=='function'||!keyOK(providerKeyId))fail();
  const issuer=labLicenseKeyId(licensePublicKey),lease=labLicenseKeyId(leasePublicKey);
  if(new Set([providerKeyId,issuer,lease]).size!==3)fail();
  // Verify the issuer pair without persisting a license.
  issueLabLicense(licensePrivateKey,licensePublicKey,{version:1,licenseId,installationId,revision:1,kind:'SUBSCRIPTION',issuedAt:0,startsAt:0,expiresAt:1,modules:['commercial']});
  this.#billing=billing;this.#authority=authority;this.#subject=subjectId;this.#subscription=subscriptionId;this.#installation=installationId;this.#license=licenseId;this.#providerKeyId=providerKeyId;this.#leaseKeyId=lease;this.#private=licensePrivateKey;this.#public=licensePublicKey;this.#ring=new Map([[issuer,licensePublicKey]]);this.#clock=clock;
 }
 #run(approvedBilling,approvedAuthority,issueReceipt){
  const now=this.#clock();if(!time(now))fail();
  return this.#billing.withApprovedCoverageFromHarness(approvedBilling,now,(view,b)=>{
   if(b.subjectId!==this.#subject||b.subscriptionId!==this.#subscription||b.keyDigest!==this.#providerKeyId)fail();
   const current=this.#authority.readApprovedLicenseFromHarness(approvedAuthority);
   let cp=current.checkpoint,wire=current.wire;
   if(current.leaseKeyId!==this.#leaseKeyId||cp.subjectId!==this.#subject||cp.installationId!==this.#installation||now<cp.serverTime)fail();
   let claims;
   if(wire){
    claims=verifyLabLicense(wire,{approvedKeyRing:this.#ring,installationId:this.#installation}).claims;
    if(claims.licenseId!==this.#license||claims.kind!=='SUBSCRIPTION')fail();
   }
   const coverage=view.paidCoverage;
   if(!coverage){
    // Expiration alone is not terminal revocation. If an active licence lost its paid
    // coverage (full refund in this model), revoke the synthetic chain, never renew it.
    if(claims&&now<claims.expiresAt&&!cp.revoked)cp=this.#authority.revokeFromHarness(cp);
    return {kind:cp.revoked?'REVOKED':'NO_PAID_COVERAGE',checkpoint:cp,licenseWire:wire,leaseWire:null};
   }
   if(cp.revoked)return {kind:'REVOKED',checkpoint:cp,licenseWire:wire,leaseWire:null};
   const modules=[...coverage.modules].sort();
   if(claims&&claims.expiresAt>coverage.endsAt)fail();
   const covered=claims&&claims.expiresAt===coverage.endsAt&&claims.startsAt>=coverage.startsAt&&same(claims.modules,modules);
   if(!covered){
    // Payment may arrive late within the period: never backdate a newly issued grant.
    if(claims&&(claims.expiresAt>coverage.startsAt||claims.revision===Number.MAX_SAFE_INTEGER))fail();
    wire=issueLabLicense(this.#private,this.#public,{version:1,licenseId:this.#license,installationId:this.#installation,revision:claims?claims.revision+1:1,kind:'SUBSCRIPTION',issuedAt:now,startsAt:now,expiresAt:coverage.endsAt,modules});
    cp=this.#authority.admitFromHarness(cp,wire,this.#ring);
   }
   // Recheck trusted clock before receipt; authority independently checks its time.
   if(this.#clock()!==now)fail();
   if(!issueReceipt)return {kind:covered?'ALREADY_CURRENT':'ADMITTED',checkpoint:cp,licenseWire:wire,leaseWire:null};
   const receipt=this.#authority.leaseFromHarness(cp,this.#ring);
   return {kind:'RECEIPT',checkpoint:receipt.checkpoint,licenseWire:wire,leaseWire:receipt.wire};
  });
 }
 reconcile(approvedBilling,approvedAuthority){return this.#run(approvedBilling,approvedAuthority,false)}
 receipt(approvedBilling,approvedAuthority){return this.#run(approvedBilling,approvedAuthority,true)}
}
