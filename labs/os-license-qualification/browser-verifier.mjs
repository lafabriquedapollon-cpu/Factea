import {fail,uuid,hash,fromHex,toHex,parseWire,signedBytes,MAX_WIRE} from './wire.mjs';
import {evaluateLabUsage} from './usage.mjs';

// Public-only verifier. The trusted ring is an out-of-band snapshot, not token-supplied.
// Native WebCrypto Ed25519 only. Unsupported engines fail closed, never downgrade.
export async function verifyBrowserLabLicense(raw,{approvedKeyRing,installationId}={}){
 try{
  if(!uuid(installationId)||!(approvedKeyRing instanceof Map)||approvedKeyRing.size<1||approvedKeyRing.size>16||!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>MAX_WIRE)fail();
  const wire=new Uint8Array(raw),x=parseWire(wire),ring=new Map();
  for(const [id,spki] of approvedKeyRing){
   if(!hash(id)||!(spki instanceof Uint8Array)||spki.byteLength!==44)fail();
   ring.set(id,new Uint8Array(spki));
  }
  if(x.claims.installationId!==installationId||!ring.has(x.keyId))fail();
  const subtle=globalThis.crypto.subtle;
  let selected;
  for(const [id,spki] of ring){
   if(toHex(new Uint8Array(await subtle.digest('SHA-256',spki)))!==id)fail();
   const k=await subtle.importKey('spki',spki,{name:'Ed25519'},false,['verify']);
   if(id===x.keyId)selected=k;
  }
  if(!selected||!await subtle.verify({name:'Ed25519'},selected,fromHex(x.signature),signedBytes(x.keyId,x.claims)))fail();
  const claims=Object.freeze({...x.claims,modules:Object.freeze(x.claims.modules)});
  return Object.freeze({keyId:x.keyId,claims,digest:toHex(new Uint8Array(await subtle.digest('SHA-256',wire)))});
 }catch{fail()}
}
export async function evaluateBrowserLabUsage(request,raw,approvedKeyRing){
 let verifiedClaims;
 // Snapshot decision inputs before async verification.
 const r=structuredClone(request);
 try{
  const {claims}=await verifyBrowserLabLicense(raw,{approvedKeyRing,installationId:r.installationId});
  const {version,installationId,kind,modules,startsAt,expiresAt}=claims;
  verifiedClaims={version,installationId,kind,modules,startsAt,expiresAt};
 }catch{}
 return evaluateLabUsage({...r,verifiedClaims});
}
