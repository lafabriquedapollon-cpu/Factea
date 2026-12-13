import {fail,uuid,toHex,parseWire} from './wire.mjs';
import {parseLeaseWire,verifyBrowserLabLease,projectLabLeaseTime} from './lease-wire.mjs';
import {verifyBrowserLabLicense} from './browser-verifier.mjs';
import {evaluateLabUsage} from './usage.mjs';

// Dedicated fixture, never opens a business database. Approved checkpoints are external
// harness inputs; this is not a tamper-resistant browser storage or trusted clock.
export const LAB_LICENSE_DB='factea-license-lab-c3-v1';
const STORE='state',KEY='current';
const time=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const digest=async x=>toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',x)));
const eq=(a,b)=>a===b||(a instanceof Uint8Array&&b instanceof Uint8Array&&a.length===b.length&&a.every((v,i)=>v===b[i]));
const sameRow=(a,b)=>a===b||(a&&b&&exact(a,'highWater,installationId,leaseWire,licenseWire,subjectId,version')&&a.version===b.version&&a.subjectId===b.subjectId&&a.installationId===b.installationId&&a.highWater===b.highWater&&eq(a.licenseWire,b.licenseWire)&&eq(a.leaseWire,b.leaseWire));
const sameCheckpoint=(a,b)=>a===null?b===null:exact(b,'counter,highWater,installationId,leaseDigest,licenseDigest,subjectId,version')&&Object.keys(a).every(k=>a[k]===b[k]);
function scope(){
 if(!globalThis.isSecureContext||location.protocol!=='http:'||location.hostname!=='127.0.0.1'||location.pathname!=='/')fail();
}
async function open(create=false){
 scope();
 // WebKit may retain an empty catalogue entry after aborting creation. Never probe
 // an absent DB with indexedDB.open(); inspect the catalogue before any open.
 if(typeof indexedDB.databases!=='function')fail();
 const databases=await indexedDB.databases(),matches=databases.filter(d=>d.name===LAB_LICENSE_DB);
 if(create?matches.length!==0:(matches.length!==1||matches[0].version!==1))fail();
 // Keep the upgrade abort as a second fence if the catalogue changes concurrently.
 return new Promise((resolve,reject)=>{
  let failed=false,created=false;const req=indexedDB.open(LAB_LICENSE_DB,1);
  const deny=()=>{failed=true;reject(Error('Licence refusée'))};
  req.onblocked=deny;req.onerror=deny;
  req.onupgradeneeded=e=>{if(!create||e.oldVersion!==0){failed=true;req.transaction.abort();return}created=true;req.result.createObjectStore(STORE)};
  req.onsuccess=()=>{const db=req.result;if(failed||created!==create||db.version!==1||db.objectStoreNames.length!==1||!db.objectStoreNames.contains(STORE)){db.close();deny();return}resolve(db)};
 });
}
function transaction(db,mode,fn){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),s=tx.objectStore(STORE),q=s.getAllKeys(),v=s.getAll();let result,failed=false;
  const deny=()=>{failed=true;try{tx.abort()}catch{}};
  tx.onerror=()=>reject(Error('Licence refusée'));tx.onabort=()=>reject(Error('Licence refusée'));tx.oncomplete=()=>failed?reject(Error('Licence refusée')):resolve(result);
  v.onsuccess=()=>{try{
   if(s.keyPath!==null||s.autoIncrement||s.indexNames.length||q.result.length!==v.result.length||q.result.length>1||(q.result.length===1&&q.result[0]!==KEY))fail();
   result=fn(v.result[0]??null,s);
  }catch{deny()}};
 });
}
async function withDB(fn,create=false){const db=await open(create);try{return await fn(db)}finally{db.close()}}
function validateRow(r,subjectId,installationId){
 if(!exact(r,'highWater,installationId,leaseWire,licenseWire,subjectId,version')||r.version!==1||r.subjectId!==subjectId||r.installationId!==installationId||!time(r.highWater)||!(r.licenseWire instanceof Uint8Array)||!(r.leaseWire instanceof Uint8Array))fail();
 const license=parseWire(r.licenseWire).claims,lease=parseLeaseWire(r.leaseWire).claims;
 if(license.installationId!==installationId||lease.installationId!==installationId||lease.subjectId!==subjectId||r.highWater<lease.serverTime)fail();
 return {license,lease};
}
async function checkpoint(r,subjectId,installationId){
 if(r===null)return null;const {lease}=validateRow(r,subjectId,installationId);
 const licenseDigest=await digest(r.licenseWire);
 if(lease.licenseDigest!==licenseDigest)fail();
 return Object.freeze({version:1,subjectId,installationId,counter:lease.counter,licenseDigest,leaseDigest:await digest(r.leaseWire),highWater:r.highWater});
}
async function verified(r,trust){
 const license=await verifyBrowserLabLicense(r.licenseWire,{approvedKeyRing:trust.approvedKeyRing,installationId:trust.installationId});
 const lease=await verifyBrowserLabLease(r.leaseWire,{publicKey:trust.leasePublicKey,subjectId:trust.subjectId,installationId:trust.installationId,licenseDigest:license.digest,licenseKeyId:license.keyId});
 if(lease.claims.status==='ACTIVE'&&(lease.claims.serverTime<license.claims.startsAt||lease.claims.validUntil>license.claims.expiresAt))fail();
 return {license,lease};
}
function trusted(raw){
 if(!raw||!uuid(raw.subjectId)||!uuid(raw.installationId))fail();return structuredClone(raw);
}
async function compareWrite(db,old,next){
 await transaction(db,'readwrite',(current,s)=>{if(!sameRow(current,old))fail();s.put(next,KEY)});
}
export async function initializeBrowserLicenseLab(){return withDB(async db=>{await transaction(db,'readonly',r=>{if(r!==null)fail()});return null},true)}
export async function admitBrowserLicenseLab({approved,licenseWire,leaseWire,trust:rawTrust,wallNow}){
 const trust=trusted(rawTrust),anchor=structuredClone(approved);
 if(!(licenseWire instanceof Uint8Array)||licenseWire.length>4096||!(leaseWire instanceof Uint8Array)||leaseWire.length>2048||!time(wallNow))fail();
 const next={version:1,subjectId:trust.subjectId,installationId:trust.installationId,licenseWire:new Uint8Array(licenseWire),leaseWire:new Uint8Array(leaseWire),highWater:wallNow};
 const {license,lease}=await verified(next,trust),c=lease.claims;
 if(wallNow<c.serverTime||(c.status==='ACTIVE'&&wallNow>=c.validUntil))fail();
 return withDB(async db=>{
  const old=await transaction(db,'readonly',r=>r),cp=await checkpoint(old,trust.subjectId,trust.installationId);
  if(!sameCheckpoint(cp,anchor))fail();
  if(old){
   const before=validateRow(old,trust.subjectId,trust.installationId);
   if(wallNow<old.highWater||c.serverTime<before.lease.serverTime||c.counter<=before.lease.counter||before.lease.status==='REVOKED')fail();
   if(!eq(old.licenseWire,next.licenseWire)&&(license.claims.licenseId!==before.license.licenseId||license.claims.revision!==before.license.revision+1||license.claims.issuedAt<before.license.issuedAt||license.claims.kind!=='SUBSCRIPTION'))fail();
  }else if(license.claims.revision!==1)fail();
  const nextCp=await checkpoint(next,trust.subjectId,trust.installationId);
  await compareWrite(db,old,next);return nextCp;
 });
}
export async function evaluateStoredBrowserLicenseLab({approved,request,trust:rawTrust,wallNow,elapsedSinceReceipt}){
 const r=structuredClone(request);let cp=structuredClone(approved),claims,trustedNow;
 try{
  const trust=trusted(rawTrust);
  await withDB(async db=>{
   const old=await transaction(db,'readonly',v=>v);
   const current=await checkpoint(old,trust.subjectId,trust.installationId);
   if(!old||!sameCheckpoint(current,cp))fail();
   const {license,lease}=await verified(old,trust);
   const t=projectLabLeaseTime(lease.claims,{wallNow,highWater:old.highWater,elapsedSinceReceipt});
   const next={...old,highWater:t.highWater},nextCp=await checkpoint(next,trust.subjectId,trust.installationId);
   // Grant only AFTER the CAS transaction commits, including when expiry is observed.
   await compareWrite(db,old,next);cp=nextCp;
   if(t.active){const {version,installationId,kind,modules,startsAt,expiresAt}=license.claims;claims={version,installationId,kind,modules,startsAt,expiresAt};trustedNow=t.effective}
  });
 }catch{}
 return {checkpoint:cp,decision:evaluateLabUsage({...r,installationId:rawTrust?.installationId,verifiedClaims:claims,trustedNow})};
}
