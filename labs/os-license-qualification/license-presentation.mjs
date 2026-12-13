import {verifyBrowserLabLicense} from './browser-verifier.mjs';
import {verifyBrowserLabLease,projectLabLeaseTime} from './lease-wire.mjs';
const safe=()=>Object.freeze({state:'unverified',kind:null,licenseUntil:null,offlineUntil:null});
export async function presentLabLicence({licenseWire,leaseWire,trust,approvedReceipt,clock}={}){
 try{
  if(!(licenseWire instanceof Uint8Array)||licenseWire.byteLength>4096||!(leaseWire instanceof Uint8Array)||leaseWire.byteLength>2048)throw Error('Wire');
  const licenceBytes=new Uint8Array(licenseWire),leaseBytes=new Uint8Array(leaseWire);
  const t=structuredClone(trust),receipt=structuredClone(approvedReceipt),c=structuredClone(clock);
  const license=await verifyBrowserLabLicense(licenceBytes,{approvedKeyRing:t.approvedKeyRing,installationId:t.installationId});
  const lease=await verifyBrowserLabLease(leaseBytes,{publicKey:t.leasePublicKey,subjectId:t.subjectId,installationId:t.installationId,licenseDigest:license.digest,licenseKeyId:license.keyId});
  if(!receipt||receipt.counter!==lease.claims.counter||receipt.digest!==lease.digest)throw Error('Receipt');
  const x=lease.claims,l=license.claims;
  if(x.status==='REVOKED')return Object.freeze({state:'revoked',kind:l.kind,licenseUntil:l.expiresAt,offlineUntil:null});
  if(x.serverTime<l.startsAt||x.validUntil>l.expiresAt)throw Error('Interval');
  const time=projectLabLeaseTime(x,c);
  return Object.freeze({state:time.effective>=l.expiresAt?'expired':time.active?'active':'refresh',kind:l.kind,licenseUntil:l.expiresAt,offlineUntil:x.validUntil});
 }catch{return safe()}
}
