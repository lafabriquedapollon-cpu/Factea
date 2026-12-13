import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {OS_MODULE_IDS} from '../src/domain/osModuleRegistry.ts';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';
import {LabContactAuthority} from '../labs/os-authority-qualification/authority.mjs';
import {issueLabLicense,labLicenseKeyId} from '../labs/os-license-qualification/license.mjs';
import {LabLicenseAuthority,LAB_LEASE_MS,verifyLabLease} from '../labs/os-license-qualification/lease.mjs';
import {createLabContactUsageGate} from '../labs/os-license-qualification/contact-pilot.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',member='44444444-4444-4444-8444-444444444444',installationId='55555555-5555-4555-8555-555555555555',lic='66666666-6666-4666-8666-666666666666';
const at='2026-12-13T00:00:00.000Z',start=Date.parse(at),end=start+30*LAB_LEASE_MS;
const fields={name:'Client fictif',company:'',address:'Adresse fictive',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
const req=(command,payload,companyId=a,revision=1)=>({command,payload,companyId,revision,requestId:randomUUID()});
const base=initializeCompanyPolicy(a,owner,at),p=changeCompanyPolicy(base,a,owner,0,{kind:'SET_GRANTS',subject:member,grants:[{module:'contacts',actions:['READ']}]},at,true);
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-license-authority-')),issuer=generateKeyPairSync('ed25519'),lease=generateKeyPairSync('ed25519'),ring=new Map([[labLicenseKeyId(issuer.publicKey),issuer.publicKey]]);
 let now=start,state=null;const claim={version:1,licenseId:lic,installationId,revision:1,kind:'TRIAL',issuedAt:start,startsAt:start,expiresAt:end,modules:['contacts']};
 const wire=issueLabLicense(issuer.privateKey,issuer.publicKey,claim),authority=new LabLicenseAuthority({directory,subjectId:owner,installationId,leasePrivateKey:lease.privateKey,leasePublicKey:lease.publicKey,clock:()=>now,create:true});
 let cp=authority.admitFromHarness(authority.checkpointFromHarness(),wire,ring);
 const refresh=()=>{const r=authority.leaseFromHarness(cp,ring);cp=r.checkpoint;const v=verifyLabLease(r.wire,{publicKey:lease.publicKey,subjectId:owner,installationId,licenseDigest:cp.digest});state={licenseWire:wire,approvedKeyRing:ring,leaseWire:r.wire,leasePublicKey:lease.publicKey,approvedReceipt:{counter:v.claims.counter,digest:v.digest},highWater:now,elapsedSinceReceipt:0};return state};
 refresh();
 const catalogue=Object.fromEntries(OS_MODULE_IDS.map(m=>[m,m==='contacts'?'PREMIUM':'FREE']));
 const contacts=new LabContactAuthority({clock:()=>now,usageGateFromHarness:createLabContactUsageGate({companyId:a,subjectId:owner,installationId,approvedCatalogue:catalogue,readApprovedLeaseFromHarness:()=>state})});
 contacts.admitPolicyFromHarness(p);contacts.admitPolicyFromHarness(initializeCompanyPolicy(b,owner,at));
 t.after(()=>{contacts.close();authority.close();rmSync(directory,{recursive:true,force:true})});
 return {contacts,refresh,token:(actor=owner,company=a)=>contacts.issueAfterVerifiedIdentityFromHarness(company,actor),setNow:n=>now=n,now:()=>now,state:()=>state,setState:s=>state=s,revoke:()=>{cp=authority.revokeFromHarness(cp);return refresh()}};
}
test('real contact dispatcher commits signed permitted write, protects read when lease expires, no new receipt or mutation',t=>{
 const f=fixture(t),s=f.contacts,token=f.token(),q=req('contacts.create',{fields}),r=s.dispatch(token,q);
 const before=s.inspectFromHarness(a);assert.equal(before.contacts.length,1);assert.equal(before.receipts.length,1);assert.equal(before.journal.length,1);
 f.setNow(start+LAB_LEASE_MS);const fresh=f.token();
 const read=s.dispatch(fresh,req('contacts.get',{id:r.id}));assert.equal(read.fields.name,fields.name);
 assert.throws(()=>s.dispatch(fresh,req('contacts.create',{fields:{...fields,name:'Autre'}})));
 assert.throws(()=>s.dispatch(fresh,q)); // replay does not bypass current licence; prior committed receipt unchanged
 assert.throws(()=>s.dispatch(fresh,req('contacts.update',{id:r.id,expected:read.expected,fields:{...fields,name:'Changement'}})));
 assert.deepEqual(s.inspectFromHarness(a),before);
 assert.equal(s.inspectDenialsFromHarness().length,3);
});
test('signed refresh restores writes; revoked receipt denies while existing contacts remain readable',t=>{
 const f=fixture(t),s=f.contacts,first=s.dispatch(f.token(),req('contacts.create',{fields}));
 f.setNow(start+LAB_LEASE_MS);f.refresh();const token=f.token(),detail=s.dispatch(token,req('contacts.get',{id:first.id}));
 s.dispatch(token,req('contacts.update',{id:first.id,expected:detail.expected,fields:{...fields,name:'Modifié'}}));
 const before=s.inspectFromHarness(a);assert.equal(before.contacts[0].name,'Modifié');
 f.setNow(f.now()+100);f.revoke();assert.throws(()=>s.dispatch(token,req('contacts.create',{fields:{...fields,name:'Autre'}})));
 assert.equal(s.dispatch(token,req('contacts.get',{id:first.id})).fields.name,'Modifié');assert.deepEqual(s.inspectFromHarness(a),before);
});
test('valid licence cannot bypass member read-only, wrong company, stale policy or arbitrary scope',t=>{
 const f=fixture(t),s=f.contacts,reader=f.token(member),ownerToken=f.token(),other=f.token(owner,b);
 const q=req('contacts.create',{fields});
 assert.throws(()=>s.dispatch(reader,q));assert.throws(()=>s.dispatch(ownerToken,{...q,companyId:b,revision:0}));assert.throws(()=>s.dispatch(other,req('contacts.create',{fields},b,0)));
 assert.throws(()=>s.dispatch(ownerToken,{...q,verifiedClaims:{},safetyAllowed:true}));
 assert.throws(()=>s.dispatch(ownerToken,{...q,revision:0}));
 assert.equal(s.inspectFromHarness(a).contacts.length,0);assert.equal(s.inspectFromHarness(b).contacts.length,0);
});
test('tampered receipt, missing state and clock regression deny mutation without altering storage',t=>{
 const f=fixture(t),s=f.contacts,token=f.token(),original=f.state(),before=s.inspectFromHarness(a),q=req('contacts.create',{fields});
 const corrupted=Buffer.from(original.leaseWire);corrupted[0]^=1;
 for(const state of [null,{...original,leaseWire:corrupted},{...original,approvedReceipt:{...original.approvedReceipt,counter:999}},{...original,highWater:start+1}]){
  f.setState(state);assert.throws(()=>s.dispatch(token,q));assert.deepEqual(s.inspectFromHarness(a),before);
 }
 f.setState(original);assert.ok(s.dispatch(token,q).id);assert.equal(s.inspectFromHarness(a).contacts.length,1);
});
test('licence gate is not exposed through raw command and default existing authority remains independent',()=>{
 const s=new LabContactAuthority({clock:()=>start});try{s.admitPolicyFromHarness(p);const token=s.issueAfterVerifiedIdentityFromHarness(a,owner);assert.ok(s.dispatch(token,req('contacts.create',{fields})).id);assert.throws(()=>s.dispatch(token,req('license.activate',{})))}finally{s.close()}
});
