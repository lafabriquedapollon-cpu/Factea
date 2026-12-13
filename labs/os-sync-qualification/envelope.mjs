import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {isCompanyId} from '../../src/domain/osCompanyCatalog.ts';
import {planAuthenticatedSyncAdmission} from './admission.mjs';

// Synthetic lab only. No persistent keyring, provisioning, network or backup parser.
// Root is a trusted, independently provisioned 32-byte random secret for ONE company/epoch.
// Header: magic 8 | UUID 36 | epoch 4 | sequence 8 | parent 32 | salt 32 | nonce 12 | length 4.
const MAGIC=Buffer.from('FCTSYN01','ascii'),HEADER=136,TAG=16;
export const MAX_SYNC_LAB_BYTES=1024*1024;
const fail=()=>{throw Error('Synchronisation refusée')};
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const bytes=v=>v instanceof Uint8Array;
const validEpoch=v=>Number.isInteger(v)&&v>=1&&v<=0xffffffff;
const digest=v=>createHash('sha256').update(v).digest('hex');
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
function scope(s){
 if(!exact(s,'companyId,epoch,rootKey')||!isCompanyId(s.companyId)||!validEpoch(s.epoch)||!bytes(s.rootKey)||s.rootKey.byteLength!==32)fail();
 return s;
}
function metadata(m){
 if(!exact(m,'companyId,parentDigest,sequence')||!isCompanyId(m.companyId)||!Number.isSafeInteger(m.sequence)||m.sequence<0||!(m.sequence===0?m.parentDigest===null:hash(m.parentDigest)))fail();
 return m;
}
function derive(s,h){
 // HKDF application-specific domain + canonical UUID and epoch; salt is per-envelope random.
 const info=Buffer.concat([Buffer.from('FACTEA/sync-lab/v1/aes-256-gcm\0','ascii'),h.subarray(8,48)]);
 return Buffer.from(hkdfSync('sha256',s.rootKey,h.subarray(88,120),info,32));
}
export function sealSyncLabEnvelope(trustedScope,rawMetadata,payload){
 let key,plain;
 try{
  const s=scope(trustedScope),m=metadata(rawMetadata);
  if(s.companyId!==m.companyId||!bytes(payload)||payload.byteLength<1||payload.byteLength>MAX_SYNC_LAB_BYTES)fail();
  plain=Buffer.from(payload);
  const h=Buffer.alloc(HEADER);
  MAGIC.copy(h);h.write(m.companyId,8,36,'ascii');h.writeUInt32BE(s.epoch,44);h.writeBigUInt64BE(BigInt(m.sequence),48);
  if(m.parentDigest!==null)Buffer.from(m.parentDigest,'hex').copy(h,56);
  randomBytes(32).copy(h,88);randomBytes(12).copy(h,120);h.writeUInt32BE(plain.length,132);
  key=derive(s,h);const c=createCipheriv('aes-256-gcm',key,h.subarray(120,132),{authTagLength:TAG});
  c.setAAD(h);
  return Buffer.concat([h,c.update(plain),c.final(),c.getAuthTag()]);
 }catch{fail()}finally{key?.fill(0);plain?.fill(0)}
}
export function openSyncLabEnvelope(trustedScope,wire){
 let key,partial,tail;
 try{
  const s=scope(trustedScope);
  if(!bytes(wire)||wire.byteLength<HEADER+TAG+1||wire.byteLength>HEADER+TAG+MAX_SYNC_LAB_BYTES)fail();
  const owned=Buffer.from(wire),h=owned.subarray(0,HEADER);
  if(!h.subarray(0,8).equals(MAGIC))fail();
  const companyId=h.subarray(8,44).toString('latin1'),epoch=h.readUInt32BE(44),seq=h.readBigUInt64BE(48);
  if(companyId!==s.companyId||epoch!==s.epoch||seq>BigInt(Number.MAX_SAFE_INTEGER))fail();
  const sequence=Number(seq),parent=h.subarray(56,88).toString('hex');
  if(sequence===0&&parent!=='0'.repeat(64))fail();
  const parentDigest=sequence===0?null:parent,length=h.readUInt32BE(132);
  if(length<1||length>MAX_SYNC_LAB_BYTES||owned.length!==HEADER+length+TAG)fail();
  key=derive(s,h);const d=createDecipheriv('aes-256-gcm',key,h.subarray(120,132),{authTagLength:TAG});
  d.setAAD(h);d.setAuthTag(owned.subarray(HEADER+length));
  // No plaintext or metadata leaves this function until final authenticates the entire object.
  partial=d.update(owned.subarray(HEADER,HEADER+length));tail=d.final();
  const meta=Object.freeze({version:1,companyId,sequence,parentDigest,digest:digest(owned)});
  return {metadata:meta,payload:Buffer.concat([partial,tail])};
 }catch{fail()}finally{key?.fill(0);partial?.fill(0);tail?.fill(0)}
}
export function stageSyncLabEnvelope(trustedScope,approvedAnchor,wire){
 const opened=openSyncLabEnvelope(trustedScope,wire);
 try{
  const plan=planAuthenticatedSyncAdmission(trustedScope.companyId,approvedAnchor,opened.metadata);
  if(plan.kind==='ALREADY_CURRENT'){opened.payload.fill(0);return {plan}}
  return {plan,payload:opened.payload};
 }catch{opened.payload.fill(0);fail()}
}
