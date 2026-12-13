import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {labLicenseKeyId,issueLabLicense,verifyLabLicense,evaluateSignedLabUsage} from '../labs/os-license-qualification/license.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',lic='33333333-3333-4333-8333-333333333333',start=Date.parse('2026-12-13T00:00:00.000Z'),end=start+30*86400000;
const keys=()=>generateKeyPairSync('ed25519');
const claims={version:1,licenseId:lic,installationId:a,revision:1,kind:'TRIAL',issuedAt:start,startsAt:start,expiresAt:end,modules:['stock','projects']};
const ring=k=>new Map([[labLicenseKeyId(k.publicKey),k.publicKey]]);
const catalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,m==='stock'||m==='projects'?'PREMIUM':'FREE']));
const request={module:'stock',action:'USE_MODULE',approvedCatalogue:catalogue,installationId:a,trustedNow:start};
const issue=(k,c=claims)=>issueLabLicense(k.privateKey,k.publicKey,c);
const verify=(raw,k,installationId=a)=>verifyLabLicense(raw,{approvedKeyRing:ring(k),installationId});
test('canonical Ed25519 envelope verifies offline, claims immutable and key pinned',()=>{
 const k=keys(),wire=issue(k),v=verify(wire,k);
 assert.equal(v.keyId,labLicenseKeyId(k.publicKey));assert.equal(v.claims.licenseId,lic);assert.deepEqual(v.claims.modules,['projects','stock']);assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.claims)&&Object.isFrozen(v.claims.modules));
 assert.deepEqual(issue(k,{...claims,modules:['projects','stock']}),wire);
 assert.deepEqual(evaluateSignedLabUsage(request,wire,ring(k)),{allowed:true,reason:'ENTITLED'});
});
test('wrong installation, unknown key, mismatched signing pair and removed key deny',()=>{
 const k=keys(),other=keys(),wire=issue(k);assert.throws(()=>verify(wire,k,b));assert.throws(()=>verify(wire,other));assert.throws(()=>issueLabLicense(k.privateKey,other.publicKey,claims));
 assert.throws(()=>verifyLabLicense(wire,{approvedKeyRing:new Map(),installationId:a}));
 assert.throws(()=>verifyLabLicense(wire,{approvedKeyRing:new Map([[labLicenseKeyId(k.publicKey),other.publicKey]]),installationId:a}));
});
test('tampering claims, signature and key ID cannot create valid rights',()=>{
 const k=keys(),wire=issue(k),v=JSON.parse(wire);
 for(const patch of [{claims:{...v.claims,revision:2}},{claims:{...v.claims,modules:['finance']}},{claims:{...v.claims,installationId:b}},{signature:'0'.repeat(128)},{keyId:labLicenseKeyId(keys().publicKey)}])assert.throws(()=>verify(Buffer.from(JSON.stringify({...v,...patch})),k));
 assert.equal(evaluateSignedLabUsage({...request,verifiedClaims:claims},Buffer.from('fake'),ring(k)).allowed,false);
});
test('strict canonical wire rejects duplicates, extra fields, alternate encodings and overbudget',()=>{
 const k=keys(),w=issue(k),s=w.toString(),v=JSON.parse(s);
 for(const raw of [Buffer.from(s+' '),Buffer.from(s.replace('"magic":','"magic":"other","magic":')),Buffer.from(JSON.stringify({...v,extra:true})),Buffer.from(JSON.stringify({keyId:v.keyId,magic:v.magic,claims:v.claims,signature:v.signature})),Buffer.alloc(4097),Buffer.from([255])])assert.throws(()=>verify(raw,k));
});
test('invalid issue fields and trial duration denied; subscription interval explicit',()=>{
 const k=keys();
 for(const c of [{...claims,expiresAt:end+1},{...claims,issuedAt:start+1},{...claims,revision:0},{...claims,licenseId:b.slice(0,-1)},{...claims,modules:['stock','stock']},{...claims,modules:['unknown']},{...claims,extra:true}])assert.throws(()=>issue(k,c));
 const subscription={...claims,kind:'SUBSCRIPTION',expiresAt:start+1000};assert.equal(verify(issue(k,subscription),k).claims.expiresAt,start+1000);
});
test('expiry and untrusted clock never permit premium, existing data and free rights preserved',()=>{
 const k=keys(),w=issue(k),r=ring(k);
 assert.deepEqual(evaluateSignedLabUsage({...request,trustedNow:end},w,r),{allowed:false,reason:'EXPIRED'});
 assert.deepEqual(evaluateSignedLabUsage({...request,trustedNow:undefined},w,r),{allowed:false,reason:'TIME_UNTRUSTED'});
 for(const action of ['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING'])assert.deepEqual(evaluateSignedLabUsage({...request,action,trustedNow:undefined},null,r),{allowed:true,reason:'EXISTING_DATA_PROTECTED'});
 assert.deepEqual(evaluateSignedLabUsage({...request,module:'commercial'},null,r),{allowed:true,reason:'FREE'});
});
test('explicit trusted key ring overlap supports planned rotation, removal rejects old licence',()=>{
 const old=keys(),next=keys(),w=issue(old),n=issue(next,{...claims,revision:2});
 const overlap=new Map([...ring(old),...ring(next)]);
 assert.equal(verifyLabLicense(w,{approvedKeyRing:overlap,installationId:a}).claims.revision,1);
 assert.equal(verifyLabLicense(n,{approvedKeyRing:overlap,installationId:a}).claims.revision,2);
 assert.throws(()=>verify(w,next));assert.equal(verify(n,next).claims.revision,2);
});
