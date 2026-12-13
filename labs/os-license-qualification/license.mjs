import {sign,verify,KeyObject,createHash} from 'node:crypto';
import {OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';
import {evaluateLabUsage} from './usage.mjs';

// LAB ONLY. An externally approved public key ring and installation identity are trust inputs.
// No production key, activation, clock persistence, payment, or runtime hook.
const DOMAIN=Buffer.from('FACTEA/license-lab/v1\0','ascii'),MAGIC='FACTEA-LICENSE-LAB-1';
const DAY=86400000,MAX_WIRE=4096;
const fail=()=>{throw Error('Licence refusée')};
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const pub=k=>k instanceof KeyObject&&k.type==='public'&&k.asymmetricKeyType==='ed25519';
export function labLicenseKeyId(key){
 if(!pub(key))fail();return createHash('sha256').update(key.export({format:'der',type:'spki'})).digest('hex');
}
function canonical(x){
 if(!exact(x,'expiresAt,installationId,issuedAt,kind,licenseId,modules,revision,startsAt,version')||x.version!==1||!uuid(x.licenseId)||!uuid(x.installationId)||!Number.isSafeInteger(x.revision)||x.revision<1||!['TRIAL','SUBSCRIPTION'].includes(x.kind)||!time(x.issuedAt)||!time(x.startsAt)||!time(x.expiresAt)||x.issuedAt>x.startsAt||x.expiresAt<=x.startsAt||(x.kind==='TRIAL'&&x.expiresAt-x.startsAt!==30*DAY)||!Array.isArray(x.modules)||x.modules.length<1||x.modules.length>OS_MODULE_IDS.length||new Set(x.modules).size!==x.modules.length||!x.modules.every(m=>OS_MODULE_IDS.includes(m)))fail();
 return {version:1,licenseId:x.licenseId,installationId:x.installationId,revision:x.revision,kind:x.kind,issuedAt:x.issuedAt,startsAt:x.startsAt,expiresAt:x.expiresAt,modules:[...x.modules].sort()};
}
function signedBytes(keyId,claims){return Buffer.concat([DOMAIN,Buffer.from(keyId,'hex'),Buffer.from(JSON.stringify(claims),'utf8')])}
function parseWire(raw){
 if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>MAX_WIRE)fail();
 const bytes=Buffer.from(raw),x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(!exact(x,'claims,keyId,magic,signature')||x.magic!==MAGIC||!hash(x.keyId)||typeof x.signature!=='string'||!/^[0-9a-f]{128}$/.test(x.signature))fail();
 const claims=canonical(x.claims),owned={magic:MAGIC,keyId:x.keyId,claims,signature:x.signature};
 // Exact canonical encoding rejects duplicates, alternate ordering, whitespace and ambiguous JSON.
 if(!bytes.equals(Buffer.from(JSON.stringify(owned),'utf8')))fail();
 return owned;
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
