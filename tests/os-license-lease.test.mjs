import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {issueLabLicense,labLicenseKeyId} from '../labs/os-license-qualification/license.mjs';
import {LabLicenseAuthority,LAB_LEASE_MS,verifyLabLease,projectLabLeaseTime,evaluateLeasedLabUsage} from '../labs/os-license-qualification/lease.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',subject='33333333-3333-4333-8333-333333333333',lic='44444444-4444-4444-8444-444444444444';
const start=Date.parse('2026-12-13T00:00:00Z'),end=start+30*LAB_LEASE_MS;
const trial={version:1,licenseId:lic,installationId:a,revision:1,kind:'TRIAL',issuedAt:start,startsAt:start,expiresAt:end,modules:['stock']};
const key=()=>generateKeyPairSync('ed25519');
const catalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,m==='stock'?'PREMIUM':'FREE']));
const request={module:'stock',action:'USE_MODULE',approvedCatalogue:catalogue,trustedNow:start};
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-license-authority-')),issuer=key(),lease=key(),ring=new Map([[labLicenseKeyId(issuer.publicKey),issuer.publicKey]]);
 let now=start;const opts={directory,subjectId:subject,installationId:a,leasePrivateKey:lease.privateKey,leasePublicKey:lease.publicKey,clock:()=>now};
 const authority=new LabLicenseAuthority({...opts,create:true}),issue=(c=trial)=>issueLabLicense(issuer.privateKey,issuer.publicKey,c),wire=issue();
 const initial=authority.admitFromHarness(authority.checkpointFromHarness(),wire,ring);
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const receipt=(r)=>{const v=verifyLabLease(r.wire,{publicKey:lease.publicKey,subjectId:subject,installationId:a,licenseDigest:r.checkpoint.digest});return {counter:v.claims.counter,digest:v.digest}};
 const evaluate=(r,patch={})=>evaluateLeasedLabUsage({request,licenseWire:wire,approvedKeyRing:ring,leaseWire:r.wire,leasePublicKey:lease.publicKey,subjectId:subject,installationId:a,approvedReceipt:receipt(r),clock:{wallNow:start,highWater:start,elapsedSinceReceipt:0},...patch});
 return {directory,opts,authority,ring,lease,wire,issue,initial,receipt,evaluate,setNow:v=>now=v,reopen:cp=>new LabLicenseAuthority({...opts,approvedCheckpoint:cp})};
}
test('signed bounded lease, exact licence binding and expiry at boundary',t=>{
 const f=fixture(t),s=f.authority;try{
 const r=s.leaseFromHarness(f.initial,f.ring),v=verifyLabLease(r.wire,{publicKey:f.lease.publicKey,subjectId:subject,installationId:a,licenseDigest:r.checkpoint.digest});
 assert.equal(v.claims.validUntil,start+LAB_LEASE_MS);assert.equal(f.evaluate(r).allowed,true);
 assert.equal(f.evaluate(r,{clock:{wallNow:start+LAB_LEASE_MS,highWater:start,elapsedSinceReceipt:0}}).allowed,false);
 assert.throws(()=>verifyLabLease(r.wire,{publicKey:f.lease.publicKey,subjectId:subject,installationId:b,licenseDigest:r.checkpoint.digest}));
 const tamper=Buffer.from(r.wire);tamper[tamper.length-3]^=1;assert.equal(f.evaluate(r,{leaseWire:tamper}).allowed,false);
 }finally{s.close()}
});
test('clock regression, monotonic elapsed, missing clock and future wall time fail closed',t=>{
 const f=fixture(t),s=f.authority;try{
 const r=s.leaseFromHarness(f.initial,f.ring);
 assert.equal(f.evaluate(r,{clock:{wallNow:start+1,highWater:start+2,elapsedSinceReceipt:0}}).allowed,false);
 assert.equal(f.evaluate(r,{clock:{wallNow:start-1,highWater:0,elapsedSinceReceipt:0}}).allowed,false);
 assert.equal(f.evaluate(r,{clock:{wallNow:start,highWater:start,elapsedSinceReceipt:LAB_LEASE_MS}}).allowed,false);
 assert.equal(f.evaluate(r,{clock:{wallNow:start,highWater:start,elapsedSinceReceipt:undefined}}).allowed,false);
 assert.equal(f.evaluate(r,{clock:{wallNow:end+1,highWater:start,elapsedSinceReceipt:0}}).allowed,false);
 const v=verifyLabLease(r.wire,{publicKey:f.lease.publicKey,subjectId:subject,installationId:a,licenseDigest:r.checkpoint.digest});
 assert.deepEqual(projectLabLeaseTime(v.claims,{wallNow:start+5,highWater:start,elapsedSinceReceipt:10}),{effective:start+10,highWater:start+10,active:true});
 }finally{s.close()}
});
test('authority clock cannot regress, and lease is capped by license expiration',t=>{
 const f=fixture(t),s=f.authority;try{
 f.setNow(end-100);const r=s.leaseFromHarness(f.initial,f.ring);
 const v=verifyLabLease(r.wire,{publicKey:f.lease.publicKey,subjectId:subject,installationId:a,licenseDigest:r.checkpoint.digest});assert.equal(v.claims.validUntil,end);
 f.setNow(end-101);assert.throws(()=>s.leaseFromHarness(r.checkpoint,f.ring));assert.deepEqual(s.checkpointFromHarness(),r.checkpoint);
 f.setNow(end);assert.throws(()=>s.leaseFromHarness(r.checkpoint,f.ring));
 }finally{s.close()}
});
test('revocation blocks new grants; old offline receipt lasts only to its bound until new receipt observed',t=>{
 const f=fixture(t),s=f.authority;try{
 const r=s.leaseFromHarness(f.initial,f.ring);f.setNow(start+100);
 const revoked=s.revokeFromHarness(r.checkpoint),notice=s.leaseFromHarness(revoked,f.ring);
 assert.equal(f.evaluate(r).allowed,true); // offline cannot know of revocation yet
 assert.equal(f.evaluate(notice,{clock:{wallNow:start+100,highWater:start,elapsedSinceReceipt:0}}).allowed,false);
 assert.equal(f.evaluate(r,{approvedReceipt:f.receipt(notice)}).allowed,false);
 assert.equal(f.evaluate(r,{clock:{wallNow:start+LAB_LEASE_MS,highWater:start,elapsedSinceReceipt:0}}).allowed,false);
 assert.throws(()=>s.admitFromHarness(notice.checkpoint,f.wire,f.ring));
 for(const action of ['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING'])assert.equal(f.evaluate(notice,{request:{...request,action},clock:null}).allowed,true);
 }finally{s.close()}
});
test('one account chain and installation: repeated trial, different license and competing revision refused',t=>{
 const f=fixture(t),s=f.authority,q=f.reopen(f.initial);try{
 assert.throws(()=>s.admitFromHarness(f.initial,f.issue({...trial,installationId:b}),f.ring));
 assert.throws(()=>s.admitFromHarness(f.initial,f.issue({...trial,licenseId:b}),f.ring));
 assert.throws(()=>s.admitFromHarness(f.initial,f.issue({...trial,revision:2}),f.ring));
 const sub={...trial,kind:'SUBSCRIPTION',revision:2,expiresAt:end+LAB_LEASE_MS},cp=s.admitFromHarness(f.initial,f.issue(sub),f.ring);
 assert.throws(()=>q.admitFromHarness(f.initial,f.issue({...sub,expiresAt:end+2*LAB_LEASE_MS}),f.ring));
 assert.throws(()=>s.admitFromHarness(cp,f.wire,f.ring));
 assert.deepEqual(q.checkpointFromHarness(),cp);
 }finally{q.close();s.close()}
});
test('restart requires independently approved current authority state; rollback denied',t=>{
 const f=fixture(t),s=f.authority;s.close();
 const file=join(f.directory,'authority.sqlite'),old=join(f.directory,'old.sqlite');copyFileSync(file,old);
 const q=f.reopen(f.initial),r=q.leaseFromHarness(f.initial,f.ring);q.close();
 assert.throws(()=>f.reopen(f.initial));const z=f.reopen(r.checkpoint);z.close();copyFileSync(old,file);assert.throws(()=>f.reopen(r.checkpoint));
});
test('missing lease, wrong key, receipt rollback and substituted license cannot grant premium; free preserved',t=>{
 const f=fixture(t),s=f.authority;try{
 const r=s.leaseFromHarness(f.initial,f.ring),next=s.leaseFromHarness(r.checkpoint,f.ring);
 for(const patch of [{leaseWire:null},{leasePublicKey:key().publicKey},{approvedReceipt:f.receipt(next)},{licenseWire:f.issue({...trial,kind:'SUBSCRIPTION',revision:2})},{installationId:b}])assert.equal(f.evaluate(r,patch).allowed,false);
 assert.equal(f.evaluate(r,{request:{...request,module:'commercial'},leaseWire:null}).allowed,true);
 }finally{s.close()}
});
