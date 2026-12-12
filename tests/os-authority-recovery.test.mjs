import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {LabContactAuthority,restoreAuthorityFromHarness} from '../labs/os-authority-qualification/authority.mjs';
import {initializeCompanyPolicy,changeCompanyPolicy} from '../src/domain/osCompanyPermissions.ts';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444',at='2026-12-12T00:00:00.000Z',now=Date.parse(at);
const fields={name:'Contact fictif',company:'',address:'Adresse fictive',ice:'',ifNumber:'',phone:'0600000000',email:'test@example.invalid'};
const policy=id=>{const p=initializeCompanyPolicy(id,owner,at);return changeCompanyPolicy(p,id,owner,0,{kind:'SET_GRANTS',subject:actor,grants:[{module:'contacts',actions:['READ','WRITE']}]},at,true)};
const req=(companyId,command,payload)=>({companyId,revision:1,command,payload,requestId:randomUUID()});
function setup(t){const directory=mkdtempSync(join(tmpdir(),'factea-authority-qual-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));const h=new LabContactAuthority({fixtureDirectory:directory,create:true,clock:()=>now});h.admitPolicyFromHarness(policy(a));h.admitPolicyFromHarness(policy(b));h.close();const open=(n=now)=>new LabContactAuthority({fixtureDirectory:directory,clock:()=>n});return {directory,open}}

function empty(t){const d=mkdtempSync(join(tmpdir(),'factea-authority-qual-'));t.after(()=>rmSync(d,{recursive:true,force:true}));return d}
const file=d=>join(d,'authority.sqlite');
const restore=(snapshotDirectory,destinationDirectory,anchor)=>restoreAuthorityFromHarness({snapshotDirectory,destinationDirectory,anchor});
test('checkpoint and restore preserve both tenants, receipt replay and denial log; prior bearer invalid',t=>{
 const {open,directory}=setup(t),h=open(),snap=empty(t),dst=empty(t);
 const q=req(a,'contacts.create',{fields}),token=h.issueAfterVerifiedIdentityFromHarness(a,actor),r=h.dispatch(token,q);
 h.dispatch(h.issueAfterVerifiedIdentityFromHarness(b,actor),req(b,'contacts.create',{fields}));
 assert.throws(()=>h.dispatch(token,{...q,actorId:owner}));
 const beforeA=h.inspectFromHarness(a),beforeB=h.inspectFromHarness(b),denials=h.inspectDenialsFromHarness();
 const anchor=h.checkpointFromHarness(snap);h.close();
 const original=readFileSync(file(directory)),saved=readFileSync(file(snap));
 assert.deepEqual(restore(snap,dst,anchor),{policies:2,contacts:2,receipts:2,journal:2});
 assert.deepEqual(readFileSync(file(snap)),saved);assert.deepEqual(readFileSync(file(directory)),original);
 const next=new LabContactAuthority({fixtureDirectory:dst,clock:()=>now});
 try{assert.deepEqual(next.inspectFromHarness(a),beforeA);assert.deepEqual(next.inspectFromHarness(b),beforeB);assert.deepEqual(next.inspectDenialsFromHarness(),denials);assert.throws(()=>next.dispatch(token,q));assert.deepEqual(next.dispatch(next.issueAfterVerifiedIdentityFromHarness(a,actor),q),r);assert.deepEqual(next.inspectFromHarness(a),beforeA)}finally{next.close()}
});
test('trusted latest anchor rejects intact obsolete backup; restored revoked policy stays revoked',t=>{
 const {open}=setup(t),h=open(),old=empty(t),latest=empty(t),dst=empty(t);
 const prior=h.checkpointFromHarness(old);const p=policy(a);
 h.admitPolicyFromHarness(changeCompanyPolicy(p,a,owner,1,{kind:'REVOKE',subject:actor},at,true));
 const anchor=h.checkpointFromHarness(latest);h.close();
 assert.notEqual(prior.sha256,anchor.sha256);assert.throws(()=>restore(old,dst,anchor));assert.equal(existsSync(file(dst)),false);
 restore(latest,dst,anchor);
 const next=new LabContactAuthority({fixtureDirectory:dst,clock:()=>now});
 try{assert.throws(()=>next.issueAfterVerifiedIdentityFromHarness(a,actor));assert.throws(()=>next.admitPolicyFromHarness(p));assert.ok(next.issueAfterVerifiedIdentityFromHarness(b,actor))}finally{next.close()}
});
test('altered bytes, truncated backup and malformed independent anchor refused before destination write',t=>{
 const {open}=setup(t),h=open(),snap=empty(t),dst=empty(t),anchor=h.checkpointFromHarness(snap);h.close();
 const original=readFileSync(file(snap)),changed=Buffer.from(original);changed[changed.length-1]^=1;
 for(const bytes of [changed,original.subarray(0,original.length-1)]){writeFileSync(file(snap),bytes);assert.throws(()=>restore(snap,dst,anchor));assert.equal(existsSync(file(dst)),false)}
 writeFileSync(file(snap),original);for(const bad of [null,{...anchor,version:2},{...anchor,extra:1},{...anchor,sha256:'0'.repeat(64)}]){assert.throws(()=>restore(snap,dst,bad));assert.equal(existsSync(file(dst)),false)}
});
test('existing destination and same-directory restore/checkpoint never overwrite',t=>{
 const {open,directory}=setup(t),h=open(),snap=empty(t),anchor=h.checkpointFromHarness(snap),original=readFileSync(file(directory)),saved=readFileSync(file(snap));
 try{assert.throws(()=>h.checkpointFromHarness(directory));assert.throws(()=>h.checkpointFromHarness(snap));assert.throws(()=>restore(snap,directory,anchor));assert.throws(()=>restore(snap,snap,anchor));assert.deepEqual(readFileSync(file(directory)),original);assert.deepEqual(readFileSync(file(snap)),saved)}finally{h.close()}
});
test('structurally intact but logically inconsistent database cannot issue checkpoint',t=>{
 const {open,directory}=setup(t),h=open(),snap=empty(t);const token=h.issueAfterVerifiedIdentityFromHarness(a,actor);
 const q=req(a,'contacts.create',{fields}),r=h.dispatch(token,q);h.close();
 const raw=new DatabaseSync(file(directory));try{raw.prepare('INSERT INTO receipts VALUES (?,?,?,?,?)').run(a,actor,randomUUID(),'a'.repeat(64),r.id)}finally{raw.close()}
 const next=open();try{assert.throws(()=>next.checkpointFromHarness(snap));assert.equal(existsSync(file(snap)),false);assert.equal(next.inspectFromHarness(a).receipts.length,2)}finally{next.close()}
});
test('matching digest is not enough to admit corrupted schema; destination cleanup is fail-closed',t=>{
 const {open}=setup(t),h=open(),snap=empty(t),dst=empty(t);h.checkpointFromHarness(snap);h.close();
 const raw=new DatabaseSync(file(snap));raw.exec('DROP TRIGGER journal_no_delete');raw.close();
 const bytes=readFileSync(file(snap)),anchor={version:1,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 assert.throws(()=>restore(snap,dst,anchor));assert.equal(existsSync(file(dst)),false);assert.deepEqual(readFileSync(file(snap)),bytes)
});
