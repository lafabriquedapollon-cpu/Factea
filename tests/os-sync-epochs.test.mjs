import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {LabSyncEpochRegistry,EPOCH_LAB_LIMIT} from '../labs/os-sync-qualification/epochs.mjs';
import {openSyncLabEnvelope,sealSyncLabEnvelope} from '../labs/os-sync-qualification/envelope.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const data=Buffer.from('synthetic only'),genesis={companyId:a,sequence:0,parentDigest:null};
function setup(t){
 const directory=mkdtempSync(join(tmpdir(),'factea-sync-epoch-')),keys=new Map([[1,randomBytes(32)],[2,randomBytes(32)],[3,randomBytes(32)]]);
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const keyProvider=(company,epoch)=>company===a?keys.get(epoch):undefined;
 const options={directory,companyId:a,keyProvider};
 return {options,keys,create:()=>new LabSyncEpochRegistry({...options,create:true}),reopen:approvedCheckpoint=>new LabSyncEpochRegistry({...options,approvedCheckpoint})};
}
test('durable reservation and strict reopen with independently supplied exact checkpoint',t=>{
 const s=setup(t),r=s.create(),initial=r.checkpointFromHarness();
 const x=r.seal(initial,genesis,data);assert.equal(x.checkpoint.used,1);assert.equal(initial.used,0);r.close();
 assert.throws(()=>s.reopen(initial));assert.throws(()=>s.reopen(undefined));const q=s.reopen(x.checkpoint);
 try{assert.deepEqual(q.checkpointFromHarness(),x.checkpoint);assert.equal(q.seal(x.checkpoint,genesis,data).checkpoint.used,2)}finally{q.close()}
 const raw=readFileSync(join(s.options.directory,'epochs.sqlite'));for(const key of s.keys.values())assert.equal(raw.includes(key),false);
});
test('rotation only next epoch with new independent key, old checkpoint and old key cannot stage new write',t=>{
 const s=setup(t),r=s.create();try{
 const x=r.seal(r.checkpointFromHarness(),genesis,data),old=openSyncLabEnvelope({companyId:a,epoch:1,rootKey:s.keys.get(1)},x.wire).metadata;
 const current=r.rotateFromHarness(x.checkpoint);assert.equal(current.activeEpoch,2);assert.equal(current.used,0);
 assert.throws(()=>r.rotateFromHarness(x.checkpoint));assert.throws(()=>r.seal(x.checkpoint,genesis,data));
 const m={companyId:a,sequence:1,parentDigest:old.digest};
 const stale=sealSyncLabEnvelope({companyId:a,epoch:1,rootKey:s.keys.get(1)},m,data);
 assert.throws(()=>r.stage(current,old,stale));
 const y=r.seal(current,m,data);assert.equal(r.stage(y.checkpoint,old,y.wire).plan.kind,'STAGE_SUCCESSOR');
 }finally{r.close()}
});
test('historical recovery reads exact approved ciphertext only and does not advance registry',t=>{
 const s=setup(t),r=s.create();try{
 const x=r.seal(r.checkpointFromHarness(),genesis,data),meta=openSyncLabEnvelope({companyId:a,epoch:1,rootKey:s.keys.get(1)},x.wire).metadata;
 const current=r.rotateFromHarness(x.checkpoint),historic={companyId:a,epoch:1,sequence:0,digest:meta.digest};
 assert.deepEqual(r.recoverExactFromHarness(current,historic,x.wire).payload,data);
 for(const h of [{...historic,digest:'a'.repeat(64)},{...historic,companyId:b},{...historic,sequence:1},{...historic,epoch:2}])assert.throws(()=>r.recoverExactFromHarness(current,h,x.wire));
 assert.deepEqual(r.checkpointFromHarness(),current);s.keys.delete(1);assert.throws(()=>r.recoverExactFromHarness(current,historic,x.wire));
 assert.deepEqual(r.checkpointFromHarness(),current);
 }finally{r.close()}
});
test('reused/missing/wrong root fails closed without rotating or spending budget',t=>{
 const s=setup(t),r=s.create();try{
 const cp=r.checkpointFromHarness(),root=s.keys.get(1);s.keys.set(2,root);
 assert.throws(()=>r.rotateFromHarness(cp));s.keys.delete(2);assert.throws(()=>r.rotateFromHarness(cp));
 s.keys.set(1,randomBytes(32));assert.throws(()=>r.seal(cp,genesis,data));assert.deepEqual(r.checkpointFromHarness(),cp);
 s.keys.set(1,root);assert.equal(r.seal(cp,genesis,data).checkpoint.used,1);
 }finally{r.close()}
});
test('two connections compare exact checkpoint and stale reservation loses',t=>{
 const s=setup(t),r=s.create(),cp=r.checkpointFromHarness(),q=s.reopen(cp);
 try{const x=r.seal(cp,genesis,data);assert.throws(()=>q.seal(cp,genesis,data));assert.throws(()=>q.rotateFromHarness(cp));assert.deepEqual(q.checkpointFromHarness(),x.checkpoint);assert.equal(q.seal(x.checkpoint,genesis,data).checkpoint.used,2)}finally{q.close();r.close()}
});
test('failed seal consumes budget, exhaustion refuses until explicit rotation',t=>{
 const s=setup(t),r=s.create();try{
 let cp=r.checkpointFromHarness();assert.throws(()=>r.seal(cp,genesis,Buffer.alloc(0)));assert.throws(()=>r.seal(cp,genesis,data));
 cp=r.checkpointFromHarness();assert.equal(cp.used,1);
 for(let i=1;i<EPOCH_LAB_LIMIT;i++)cp=r.seal(cp,genesis,data).checkpoint;
 assert.equal(cp.used,EPOCH_LAB_LIMIT);assert.throws(()=>r.seal(cp,genesis,data));
 const next=r.rotateFromHarness(cp);assert.equal(r.seal(next,genesis,data).checkpoint.used,1);
 }finally{r.close()}
});
test('whole-file rollback denied with latest external checkpoint, missing/wrong company/key also denied',t=>{
 const s=setup(t),r=s.create(),old=r.checkpointFromHarness();r.close();
 const file=join(s.options.directory,'epochs.sqlite'),backup=join(s.options.directory,'old.sqlite');copyFileSync(file,backup);
 const q=s.reopen(old),latest=q.rotateFromHarness(old);q.close();
 assert.throws(()=>new LabSyncEpochRegistry({...s.options,companyId:b,approvedCheckpoint:latest}));
 const key=s.keys.get(2);s.keys.set(2,randomBytes(32));assert.throws(()=>s.reopen(latest));s.keys.set(2,key);
 copyFileSync(backup,file);assert.throws(()=>s.reopen(latest));
});
