import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {issueLabLicense,labLicenseKeyId} from '../labs/os-license-qualification/license.mjs';
import {LabLicenseState} from '../labs/os-license-qualification/state.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',lic='33333333-3333-4333-8333-333333333333',otherLic='44444444-4444-4444-8444-444444444444';
const day=86400000,start=Date.parse('2026-12-13T00:00:00.000Z'),end=start+30*day;
const trial={version:1,licenseId:lic,installationId:a,revision:1,kind:'TRIAL',issuedAt:start,startsAt:start,expiresAt:end,modules:['stock']};
const sub={...trial,revision:2,kind:'SUBSCRIPTION',issuedAt:end,startsAt:end,expiresAt:end+30*day,modules:['projects']};
const catalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,['stock','projects'].includes(m)?'PREMIUM':'FREE']));
const req={module:'stock',action:'USE_MODULE',approvedCatalogue:catalogue,trustedNow:start};
const key=()=>generateKeyPairSync('ed25519'),ring=k=>new Map([[labLicenseKeyId(k.publicKey),k.publicKey]]);
const issue=(k,c=trial)=>issueLabLicense(k.privateKey,k.publicKey,c);
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-license-state-')),options={directory,installationId:a},k=key(),r=ring(k);
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 return {directory,options,k,r,create:()=>new LabLicenseState({...options,create:true}),reopen:approvedCheckpoint=>new LabLicenseState({...options,approvedCheckpoint})};
}
test('initial signed trial, exact retry and restart retain same revision and rights',t=>{
 const f=fixture(t),s=f.create(),cp=s.checkpointFromHarness(),w=issue(f.k);
 const x=s.admitFromHarness(cp,w,f.r,start);assert.equal(x.kind,'ADMITTED');assert.equal(x.checkpoint.revision,1);assert.equal(x.checkpoint.trialUsed,true);
 assert.deepEqual(s.admitFromHarness(x.checkpoint,w,f.r,start),{kind:'ALREADY_CURRENT',checkpoint:x.checkpoint});s.close();
 assert.throws(()=>f.reopen(cp));assert.throws(()=>f.reopen(undefined));
 const q=f.reopen(x.checkpoint);try{assert.deepEqual(q.evaluate(x.checkpoint,req,f.r),{allowed:true,reason:'ENTITLED'});assert.equal(q.evaluate(x.checkpoint,{...req,trustedNow:end},f.r).allowed,false)}finally{q.close()}
});
test('renewal with retired old key, new rights replace rather than union, no rollback or repeated trial',t=>{
 const f=fixture(t),s=f.create();try{
 const w=issue(f.k),cp=s.admitFromHarness(s.checkpointFromHarness(),w,f.r,start).checkpoint,k2=key(),r2=ring(k2),next=issue(k2,sub);
 const x=s.admitFromHarness(cp,next,r2,end);assert.equal(x.checkpoint.revision,2);assert.equal(x.checkpoint.trialUsed,true);
 assert.equal(s.evaluate(x.checkpoint,{...req,trustedNow:end},r2).allowed,false);
 assert.equal(s.evaluate(x.checkpoint,{...req,module:'projects',trustedNow:end},r2).allowed,true);
 assert.throws(()=>s.admitFromHarness(x.checkpoint,w,f.r,start));
 const fresh={...trial,revision:3,issuedAt:end,startsAt:end,expiresAt:end+30*day};
 assert.throws(()=>s.admitFromHarness(x.checkpoint,issue(k2,fresh),r2,end));
 assert.throws(()=>s.admitFromHarness(x.checkpoint,issue(k2,{...sub,licenseId:otherLic,revision:3}),r2,end));
 assert.deepEqual(s.checkpointFromHarness(),x.checkpoint);
 }finally{s.close()}
});
test('future, expired, wrong installation, untrusted time and forged activation cannot change state',t=>{
 const f=fixture(t),s=f.create(),cp=s.checkpointFromHarness();try{
 const w=issue(f.k);
 for(const [raw,now,r] of [[w,start-1,f.r],[w,end,f.r],[w,NaN,f.r],[w,start,ring(key())],[issue(f.k,{...trial,installationId:b}),start,f.r],[issue(f.k,{...sub,revision:2}),end,f.r],[Buffer.from('fake'),start,f.r]])assert.throws(()=>s.admitFromHarness(cp,raw,r,now));
 assert.deepEqual(s.checkpointFromHarness(),cp);
 }finally{s.close()}
});
test('competing signed renewals and stale checkpoint are denied across two connections',t=>{
 const f=fixture(t),s=f.create(),cp=s.admitFromHarness(s.checkpointFromHarness(),issue(f.k),f.r,start).checkpoint,q=f.reopen(cp);try{
 const x=s.admitFromHarness(cp,issue(f.k,sub),f.r,end);
 assert.throws(()=>q.admitFromHarness(cp,issue(f.k,{...sub,modules:['stock']}),f.r,end));
 assert.throws(()=>q.admitFromHarness(x.checkpoint,issue(f.k,{...sub,modules:['stock']}),f.r,end));
 assert.throws(()=>q.admitFromHarness(x.checkpoint,issue(f.k,{...sub,revision:4}),f.r,end));
 assert.deepEqual(q.checkpointFromHarness(),x.checkpoint);
 }finally{q.close();s.close()}
});
test('whole-file rollback denied with current independent checkpoint',t=>{
 const f=fixture(t),s=f.create(),cp=s.admitFromHarness(s.checkpointFromHarness(),issue(f.k),f.r,start).checkpoint;s.close();
 const db=join(f.directory,'license.sqlite'),backup=join(f.directory,'old.sqlite');copyFileSync(db,backup);
 const q=f.reopen(cp),latest=q.admitFromHarness(cp,issue(f.k,sub),f.r,end).checkpoint;q.close();
 assert.throws(()=>f.reopen(cp));const z=f.reopen(latest);z.close();copyFileSync(backup,db);assert.throws(()=>f.reopen(latest));
});
test('missing or stale state and retired key never grant premium; protected data/free unaffected',t=>{
 const f=fixture(t),s=f.create(),empty=s.checkpointFromHarness();try{
 const cp=s.admitFromHarness(empty,issue(f.k),f.r,start).checkpoint;
 assert.equal(s.evaluate(empty,{...req,verifiedClaims:trial},f.r).allowed,false);
 assert.equal(s.evaluate(cp,req,ring(key())).allowed,false);
 assert.equal(s.evaluate(cp,{...req,trustedNow:undefined},f.r).allowed,false);
 for(const action of ['CONSULT_EXISTING','EXPORT_EXISTING','RECOVER_EXISTING'])assert.deepEqual(s.evaluate(null,{...req,action},new Map()),{allowed:true,reason:'EXISTING_DATA_PROTECTED'});
 assert.deepEqual(s.evaluate(null,{...req,module:'commercial'},new Map()),{allowed:true,reason:'FREE'});
 }finally{s.close()}
});
test('subscription initial activation cannot be followed by a trial; renewal issuedAt never regresses',t=>{
 const f=fixture(t),s=f.create();try{
 const first={...sub,revision:1},cp=s.admitFromHarness(s.checkpointFromHarness(),issue(f.k,first),f.r,end).checkpoint;
 assert.equal(cp.trialUsed,false);
 assert.throws(()=>s.admitFromHarness(cp,issue(f.k,{...trial,revision:2,issuedAt:end,startsAt:end,expiresAt:end+30*day}),f.r,end));
 assert.throws(()=>s.admitFromHarness(cp,issue(f.k,{...sub,issuedAt:start}),f.r,end));
 assert.deepEqual(s.checkpointFromHarness(),cp);
 }finally{s.close()}
});
