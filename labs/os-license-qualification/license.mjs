import {sign,verify,KeyObject,createHash} from 'node:crypto';
import {MAGIC,fail,uuid,canonical,signedBytes,parseWire} from './wire.mjs';
import {evaluateLabUsage} from './usage.mjs';

// LAB ONLY. An externally approved public key ring and installation identity are trust inputs.
// No production key, activation, clock persistence, payment, or runtime hook.
const pub=k=>k instanceof KeyObject&&k.type==='public'&&k.asymmetricKeyType==='ed25519';
export function labLicenseKeyId(key){
 if(!pub(key))fail();return createHash('sha256').update(key.export({format:'der',type:'spki'})).digest('hex');
}
export function issueLabLicense(privateKey,publicKey,rawClaims){
 if(!(privateKey instanceof KeyObject)||privateKey.type!=='private'||privateKey.asymmetricKeyType!=='ed25519')fail();
 const keyId=labLicenseKeyId(publicKey),claims=canonical(rawClaims),message=signedBytes(keyId,claims),proof=sign(null,message,privateKey);
 if(!verify(null,message,publicKey,proof))fail();
 return Buffer.from(JSON.stringify({magic:MAGIC,keyId,claims,signature:proof.toString('hex')}),'utf8');
}
export function verifyLabLicense(raw,{approvedKeyRing,installationId}={}){
 try{
  if(!uuid(installationId)||!(approvedKeyRing instanceof Map)||approvedKeyRing.size<1||approvedKeyRing.size>16)fail();
  // Key selection is restricted to externally trusted public keys; no key embedded in token.
  for(const [id,key] of approvedKeyRing)if(id!==labLicenseKeyId(key))fail();
  const x=parseWire(raw),key=approvedKeyRing.get(x.keyId);
  if(!key||x.claims.installationId!==installationId||!verify(null,signedBytes(x.keyId,x.claims),key,Buffer.from(x.signature,'hex')))fail();
  const claims=Object.freeze({...x.claims,modules:Object.freeze(x.claims.modules)});
  return Object.freeze({keyId:x.keyId,claims,digest:createHash('sha256').update(raw).digest('hex')});
 }catch{fail()}
}
export function evaluateSignedLabUsage(request,raw,approvedKeyRing){
 // Existing data and free rights retain their original gates; caller cannot supply verifiedClaims.
 let verifiedClaims;
 try{
  const {claims}=verifyLabLicense(raw,{approvedKeyRing,installationId:request.installationId});
  const {version,installationId,kind,modules,startsAt,expiresAt}=claims;
  verifiedClaims={version,installationId,kind,modules,startsAt,expiresAt};
 }catch{}
 return evaluateLabUsage({...request,verifiedClaims});
}
