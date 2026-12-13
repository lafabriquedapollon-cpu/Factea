import {OS_MODULE_IDS} from '../../src/domain/osModuleRegistry.ts';

// Shared byte-level profile. No cryptographic private key or issuer dependency.
export const MAGIC='FACTEA-LICENSE-LAB-1',MAX_WIRE=4096;
const DOMAIN=new TextEncoder().encode('FACTEA/license-lab/v1\0'),DAY=86400000,enc=new TextEncoder();
export const fail=()=>{throw Error('Licence refusée')};
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
export const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
export const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
export const toHex=x=>Array.from(x,b=>b.toString(16).padStart(2,'0')).join('');
export function fromHex(x){if(typeof x!=='string'||x.length%2!==0||!/^[0-9a-f]+$/.test(x))fail();return Uint8Array.from(x.match(/../g),v=>parseInt(v,16))}
export function canonical(x){
 if(!exact(x,'expiresAt,installationId,issuedAt,kind,licenseId,modules,revision,startsAt,version')||x.version!==1||!uuid(x.licenseId)||!uuid(x.installationId)||!Number.isSafeInteger(x.revision)||x.revision<1||!['TRIAL','SUBSCRIPTION'].includes(x.kind)||!time(x.issuedAt)||!time(x.startsAt)||!time(x.expiresAt)||x.issuedAt>x.startsAt||x.expiresAt<=x.startsAt||(x.kind==='TRIAL'&&x.expiresAt-x.startsAt!==30*DAY)||!Array.isArray(x.modules)||x.modules.length<1||x.modules.length>OS_MODULE_IDS.length||new Set(x.modules).size!==x.modules.length||!x.modules.every(m=>OS_MODULE_IDS.includes(m)))fail();
 return {version:1,licenseId:x.licenseId,installationId:x.installationId,revision:x.revision,kind:x.kind,issuedAt:x.issuedAt,startsAt:x.startsAt,expiresAt:x.expiresAt,modules:[...x.modules].sort()};
}
export function signedBytes(keyId,claims){
 if(!hash(keyId))fail();
 const id=fromHex(keyId),body=enc.encode(JSON.stringify(claims)),out=new Uint8Array(DOMAIN.length+id.length+body.length);
 out.set(DOMAIN);out.set(id,DOMAIN.length);out.set(body,DOMAIN.length+id.length);return out;
}
export function parseWire(raw){
 if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>MAX_WIRE)fail();
 const bytes=new Uint8Array(raw),x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(!exact(x,'claims,keyId,magic,signature')||x.magic!==MAGIC||!hash(x.keyId)||typeof x.signature!=='string'||!/^[0-9a-f]{128}$/.test(x.signature))fail();
 const claims=canonical(x.claims),owned={magic:MAGIC,keyId:x.keyId,claims,signature:x.signature},encoded=enc.encode(JSON.stringify(owned));
 if(bytes.length!==encoded.length||bytes.some((v,i)=>v!==encoded[i]))fail();
 return owned;
}
