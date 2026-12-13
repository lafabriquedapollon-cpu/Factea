import {DatabaseSync} from 'node:sqlite';
import {createHash,sign,verify,KeyObject} from 'node:crypto';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {uuid,hash,fail,parseWire} from './wire.mjs';
import {verifyLabLicense,labLicenseKeyId,evaluateSignedLabUsage} from './license.mjs';

// Lab-only account authority, not an activation endpoint. Account identity, key rings,
// owner decisions, server clock and independent checkpoint are trusted harness inputs.
export const LAB_LEASE_MS=24*60*60*1000; // candidate test policy, not a commercial promise
const APP_ID=1178681686,DOMAIN=Buffer.from('FACTEA/license-lease-lab/v1\0','ascii');
const sha=x=>createHash('sha256').update(x).digest('hex');
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const time=x=>Number.isSafeInteger(x)&&x>=0;
const schema=`CREATE TABLE account(id INTEGER PRIMARY KEY CHECK(id=1), subject TEXT NOT NULL, installation TEXT NOT NULL, wire BLOB, revoked INTEGER NOT NULL CHECK(revoked IN(0,1)), counter INTEGER NOT NULL CHECK(counter>=0), server_time INTEGER NOT NULL CHECK(server_time>=0), CHECK(wire IS NOT NULL OR revoked=0)) STRICT;`;
const schemaRows=db=>JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
const same=(a,b)=>exact(b,'counter,digest,installationId,revoked,serverTime,subjectId,version')&&Object.keys(a).every(k=>a[k]===b[k]);
function pathFor(directory,create){
 if(typeof directory!=='string'||!/^factea-license-authority-[A-Za-z0-9]{6}$/.test(basename(directory))||lstatSync(directory).isSymbolicLink()||dirname(realpathSync(directory))!==realpathSync(tmpdir()))fail();
 const p=join(realpathSync(directory),'authority.sqlite');
 if(create?existsSync(p):(!existsSync(p)||!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink()))fail();
 return p;
}
function leaseClaims(x){
 if(!exact(x,'counter,installationId,licenseDigest,serverTime,status,subjectId,validUntil,version')||x.version!==1||!uuid(x.subjectId)||!uuid(x.installationId)||!hash(x.licenseDigest)||!Number.isSafeInteger(x.counter)||x.counter<1||!time(x.serverTime)||!time(x.validUntil)||!['ACTIVE','REVOKED'].includes(x.status)||(x.status==='ACTIVE'?(x.validUntil<=x.serverTime||x.validUntil-x.serverTime>LAB_LEASE_MS):x.validUntil!==x.serverTime))fail();
 return {version:1,subjectId:x.subjectId,installationId:x.installationId,licenseDigest:x.licenseDigest,counter:x.counter,serverTime:x.serverTime,validUntil:x.validUntil,status:x.status};
}
const message=(id,claims)=>Buffer.concat([DOMAIN,Buffer.from(id,'hex'),Buffer.from(JSON.stringify(claims))]);
function issueLease(privateKey,publicKey,raw){
 if(!(privateKey instanceof KeyObject)||privateKey.type!=='private'||privateKey.asymmetricKeyType!=='ed25519')fail();
 const keyId=labLicenseKeyId(publicKey),claims=leaseClaims(raw),m=message(keyId,claims),signature=sign(null,m,privateKey);
 if(!verify(null,m,publicKey,signature))fail();
 return Buffer.from(JSON.stringify({keyId,claims,signature:signature.toString('hex')}));
}
export function verifyLabLease(raw,{publicKey,subjectId,installationId,licenseDigest}={}){
 try{
  if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>2048)fail();
  const bytes=Buffer.from(raw),x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),keyId=labLicenseKeyId(publicKey);
  if(!exact(x,'claims,keyId,signature')||x.keyId!==keyId||typeof x.signature!=='string'||!/^[0-9a-f]{128}$/.test(x.signature))fail();
  const claims=leaseClaims(x.claims);
  if(claims.subjectId!==subjectId||claims.installationId!==installationId||claims.licenseDigest!==licenseDigest||!bytes.equals(Buffer.from(JSON.stringify({keyId,claims,signature:x.signature})))||!verify(null,message(keyId,claims),publicKey,Buffer.from(x.signature,'hex')))fail();
  return Object.freeze({claims:Object.freeze(claims),digest:sha(bytes)});
 }catch{fail()}
}
export class LabLicenseAuthority{
 #db;#subject;#installation;#private;#public;#clock;
 constructor({directory,subjectId,installationId,leasePrivateKey,leasePublicKey,clock,create=false,approvedCheckpoint}){
  if(!uuid(subjectId)||!uuid(installationId)||typeof clock!=='function'||typeof create!=='boolean'||(create&&approvedCheckpoint!==undefined))fail();
  // Validate key pair before touching disk; no private material persisted in DB.
  issueLease(leasePrivateKey,leasePublicKey,{version:1,subjectId,installationId,licenseDigest:'0'.repeat(64),counter:1,serverTime:0,validUntil:0,status:'REVOKED'});
  this.#subject=subjectId;this.#installation=installationId;this.#private=leasePrivateKey;this.#public=leasePublicKey;this.#clock=clock;
  this.#db=new DatabaseSync(pathFor(directory,create));
  try{
   this.#db.exec('PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL;PRAGMA trusted_schema=OFF;');
   if(this.#db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete')fail();
   if(create)this.#tx(()=>{this.#db.exec(schema+'PRAGMA application_id='+APP_ID+';PRAGMA user_version=1;');this.#db.prepare('INSERT INTO account VALUES(1,?,?,NULL,0,0,0)').run(subjectId,installationId)});
   const reference=new DatabaseSync(':memory:');try{reference.exec(schema);if(schemaRows(reference)!==schemaRows(this.#db))fail()}finally{reference.close()}
   if(this.#db.prepare('PRAGMA application_id').get().application_id!==APP_ID||this.#db.prepare('PRAGMA user_version').get().user_version!==1||this.#db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')fail();
   this.#tx(()=>{const s=this.#state();if(!create&&!same(s.checkpoint,approvedCheckpoint))fail()});
  }catch{this.#db.close();fail()}
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const v=fn();this.#db.exec('COMMIT');return v}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #state(){
  const rows=this.#db.prepare('SELECT * FROM account').all();
  if(rows.length!==1)fail();const r=rows[0];
  if(r.subject!==this.#subject||r.installation!==this.#installation||![0,1].includes(r.revoked)||!time(r.counter)||!time(r.server_time))fail();
  const wire=r.wire===null?null:Buffer.from(r.wire),claims=wire===null?null:parseWire(wire).claims;
  if(claims&&claims.installationId!==this.#installation)fail();
  const checkpoint=Object.freeze({version:1,subjectId:this.#subject,installationId:this.#installation,digest:wire===null?null:sha(wire),revoked:r.revoked===1,counter:r.counter,serverTime:r.server_time});
  return {wire,claims,checkpoint};
 }
 #expect(approved){const s=this.#state();if(!same(s.checkpoint,approved))fail();return s}
 #next(s){const now=this.#clock();if(!time(now)||now<s.checkpoint.serverTime||s.checkpoint.counter>=Number.MAX_SAFE_INTEGER)fail();return {now,counter:s.checkpoint.counter+1}}
 checkpointFromHarness(){return this.#tx(()=>this.#state().checkpoint)}
 admitFromHarness(approved,raw,approvedKeyRing){
  if(!(raw instanceof Uint8Array)||raw.byteLength<1||raw.byteLength>4096)fail();
  const wire=Buffer.from(raw),{claims:c}=verifyLabLicense(wire,{approvedKeyRing,installationId:this.#installation});
  return this.#tx(()=>{
   const s=this.#expect(approved),{now,counter}=this.#next(s);
   if(s.checkpoint.revoked||now<c.startsAt||now>=c.expiresAt)fail();
   if(s.wire?.equals(wire))return s.checkpoint;
   if(!s.claims){if(c.revision!==1)fail()}
   else if(c.licenseId!==s.claims.licenseId||c.revision!==s.claims.revision+1||c.issuedAt<s.claims.issuedAt||c.kind!=='SUBSCRIPTION')fail();
   this.#db.prepare('UPDATE account SET wire=?,counter=?,server_time=? WHERE id=1').run(wire,counter,now);return this.#state().checkpoint;
  });
 }
 revokeFromHarness(approved){
  return this.#tx(()=>{
   const s=this.#expect(approved);if(!s.wire||s.checkpoint.revoked)fail();
   const {now,counter}=this.#next(s);this.#db.prepare('UPDATE account SET revoked=1,counter=?,server_time=? WHERE id=1').run(counter,now);return this.#state().checkpoint;
  });
 }
 leaseFromHarness(approved,approvedKeyRing){
  return this.#tx(()=>{
   const s=this.#expect(approved);if(!s.wire)fail();
   const {now,counter}=this.#next(s),revoked=s.checkpoint.revoked;
   if(!revoked)verifyLabLicense(s.wire,{approvedKeyRing,installationId:this.#installation});
   const validUntil=revoked?now:Math.min(now+LAB_LEASE_MS,s.claims.expiresAt);
   if(!revoked&&(now<s.claims.startsAt||!time(validUntil)||validUntil<=now))fail();
   const wire=issueLease(this.#private,this.#public,{version:1,subjectId:this.#subject,installationId:this.#installation,licenseDigest:s.checkpoint.digest,counter,serverTime:now,validUntil,status:revoked?'REVOKED':'ACTIVE'});
   this.#db.prepare('UPDATE account SET counter=?,server_time=? WHERE id=1').run(counter,now);
   return {wire,checkpoint:this.#state().checkpoint};
  });
 }
 close(){this.#db.close()}
}
// Pure clock projection. Persist the last observed effective time separately (C3).
// A local wall clock or monotonic source is not trustworthy against a modified client.
export function projectLabLeaseTime(claims,{wallNow,highWater,elapsedSinceReceipt}={}){
 const c=leaseClaims(claims);
 if(!time(wallNow)||!time(highWater)||!time(elapsedSinceReceipt)||wallNow<c.serverTime||wallNow<highWater||!time(c.serverTime+elapsedSinceReceipt))fail();
 const effective=Math.max(wallNow,highWater,c.serverTime+elapsedSinceReceipt);
 return Object.freeze({effective,highWater:effective,active:c.status==='ACTIVE'&&effective<c.validUntil});
}
export function evaluateLeasedLabUsage({request,licenseWire,approvedKeyRing,leaseWire,leasePublicKey,subjectId,installationId,approvedReceipt,clock}){
 let trustedNow;
 try{
  const license=verifyLabLicense(licenseWire,{approvedKeyRing,installationId});
  if(labLicenseKeyId(leasePublicKey)===license.keyId)fail();
  const lease=verifyLabLease(leaseWire,{publicKey:leasePublicKey,subjectId,installationId,licenseDigest:license.digest});
  if(!exact(approvedReceipt,'counter,digest')||approvedReceipt.counter!==lease.claims.counter||approvedReceipt.digest!==lease.digest)fail();
  const t=projectLabLeaseTime(lease.claims,clock);
  if(t.active)trustedNow=t.effective;
 }catch{}
 return evaluateSignedLabUsage({...request,installationId,trustedNow},licenseWire,approvedKeyRing);
}
