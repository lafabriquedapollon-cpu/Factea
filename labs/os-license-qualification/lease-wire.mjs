import {uuid,hash,fail,fromHex,toHex} from './wire.mjs';
export const LAB_LEASE_MS=86400000;
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const time=x=>Number.isSafeInteger(x)&&x>=0;
const enc=new TextEncoder(),domain=enc.encode('FACTEA/license-lease-lab/v1\0');
export function leaseClaims(x){
 if(!exact(x,'counter,installationId,licenseDigest,serverTime,status,subjectId,validUntil,version')||x.version!==1||!uuid(x.subjectId)||!uuid(x.installationId)||!hash(x.licenseDigest)||!Number.isSafeInteger(x.counter)||x.counter<1||!time(x.serverTime)||!time(x.validUntil)||!['ACTIVE','REVOKED'].includes(x.status)||(x.status==='ACTIVE'?(x.validUntil<=x.serverTime||x.validUntil-x.serverTime>LAB_LEASE_MS):x.validUntil!==x.serverTime))fail();
 return {version:1,subjectId:x.subjectId,installationId:x.installationId,licenseDigest:x.licenseDigest,counter:x.counter,serverTime:x.serverTime,validUntil:x.validUntil,status:x.status};
}

export function leaseMessage(id,claims){
 if(!hash(id))fail();const k=fromHex(id),body=enc.encode(JSON.stringify(claims)),out=new Uint8Array(domain.length+k.length+body.length);
 out.set(domain);out.set(k,domain.length);out.set(body,domain.length+k.length);return out;
}
export function parseLeaseWire(raw){
 if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>2048)fail();
 const bytes=new Uint8Array(raw),x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(!exact(x,'claims,keyId,signature')||!hash(x.keyId)||typeof x.signature!=='string'||!/^[0-9a-f]{128}$/.test(x.signature))fail();
 const claims=leaseClaims(x.claims),canonical=enc.encode(JSON.stringify({keyId:x.keyId,claims,signature:x.signature}));
 if(bytes.length!==canonical.length||bytes.some((b,i)=>b!==canonical[i]))fail();
 return {keyId:x.keyId,claims,signature:x.signature};
}
export function projectLabLeaseTime(claims,{wallNow,highWater,elapsedSinceReceipt}={}){
 const c=leaseClaims(claims);
 if(!time(wallNow)||!time(highWater)||!time(elapsedSinceReceipt)||wallNow<c.serverTime||wallNow<highWater||!time(c.serverTime+elapsedSinceReceipt))fail();
 const effective=Math.max(wallNow,highWater,c.serverTime+elapsedSinceReceipt);
 return Object.freeze({effective,highWater:effective,active:c.status==='ACTIVE'&&effective<c.validUntil});
}

export async function verifyBrowserLabLease(raw,{publicKey,subjectId,installationId,licenseDigest,licenseKeyId}={}){
 try{
  if(!(publicKey instanceof Uint8Array)||publicKey.byteLength!==44||!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>2048)fail();
  const wire=new Uint8Array(raw),spki=new Uint8Array(publicKey),x=parseLeaseWire(wire),subtle=globalThis.crypto.subtle;
  const id=toHex(new Uint8Array(await subtle.digest('SHA-256',spki)));
  if(id!==x.keyId||id===licenseKeyId||x.claims.subjectId!==subjectId||x.claims.installationId!==installationId||x.claims.licenseDigest!==licenseDigest)fail();
  const key=await subtle.importKey('spki',spki,{name:'Ed25519'},false,['verify']);
  if(!await subtle.verify({name:'Ed25519'},key,fromHex(x.signature),leaseMessage(id,x.claims)))fail();
  return Object.freeze({claims:Object.freeze(x.claims),digest:toHex(new Uint8Array(await subtle.digest('SHA-256',wire)))});
 }catch{fail()}
}
