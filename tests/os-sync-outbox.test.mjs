import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {LabSyncEpochRegistry} from '../labs/os-sync-qualification/epochs.mjs';
import {openSyncLabEnvelope} from '../labs/os-sync-qualification/envelope.mjs';
import {LabSyncOutbox,LabMemoryRelay} from '../labs/os-sync-qualification/outbox.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const data=Buffer.from('SYNTHETIC sensitive payload only');
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'factea-sync-outbox-')),ed=mkdtempSync(join(tmpdir(),'factea-sync-epoch-'));
 const keys=[randomBytes(32),randomBytes(32)],epochs=new LabSyncEpochRegistry({directory:ed,companyId:a,keyProvider:(c,e)=>c===a?keys[e-1]:undefined,create:true});
 t.after(()=>{epochs.close();rmSync(dir,{recursive:true,force:true});rmSync(ed,{recursive:true,force:true})});
 const first=epochs.seal(epochs.checkpointFromHarness(),{companyId:a,sequence:0,parentDigest:null},data);
 const root=openSyncLabEnvelope({companyId:a,epoch:1,rootKey:keys[0]},first.wire).metadata;
 const next=epochs.seal(first.checkpoint,{companyId:a,sequence:1,parentDigest:root.digest},data);
 const options={directory:dir,companyId:a,epochs};
 const relay=new LabMemoryRelay();relay.seed(a,first.wire);relay.seed(b,first.wire);
 const out=new LabSyncOutbox({...options,create:true,initialWire:first.wire,approvedAnchor:root,approvedEpoch:next.checkpoint});
 return {dir,epochs,keys,root,first,next,options,relay,out,reopen:(anchor,cp=next.checkpoint)=>new LabSyncOutbox({...options,approvedAnchor:anchor,approvedEpoch:cp})};
}
test('exact ciphertext queued durably then published; other relay slot untouched',t=>{
 const s=setup(t),o=s.out;try{
 const digest=o.prepare(s.root,s.next.checkpoint,s.next.wire);assert.equal(o.prepare(s.root,s.next.checkpoint,s.next.wire),digest);
 const h=o.publish(s.root,s.next.checkpoint,s.relay);
 assert.equal(h.sequence,1);assert.equal(h.digest,digest);assert.deepEqual(o.inspectFromHarness(),{anchor:h,pendingDigest:null});
 assert.deepEqual(s.relay.read(a),s.next.wire);assert.deepEqual(s.relay.read(b),s.first.wire);
 assert.throws(()=>o.publish(s.root,s.next.checkpoint,s.relay));
 assert.equal(readFileSync(join(s.dir,'outbox.sqlite')).includes(data),false);
 }finally{o.close()}
});
test('response lost after remote CAS; restart retries same bytes without a second write or seal',t=>{
 const s=setup(t),o=s.out;let writes=0;
 o.prepare(s.root,s.next.checkpoint,s.next.wire);
 const dropped={read:c=>s.relay.read(c),cas:(...args)=>{writes++;assert.equal(s.relay.cas(...args),true);throw Error('ACK lost')}};
 try{assert.throws(()=>o.publish(s.root,s.next.checkpoint,dropped));assert.equal(o.inspectFromHarness().anchor.digest,s.root.digest)}finally{o.close()}
 const q=s.reopen(s.root);try{
 const h=q.publish(s.root,s.next.checkpoint,dropped);assert.equal(h.sequence,1);assert.equal(writes,1);assert.deepEqual(s.epochs.checkpointFromHarness(),s.next.checkpoint);
 }finally{q.close()}
});
test('unavailable before send, false positive acknowledgement and stale readback never advance local state',t=>{
 const s=setup(t),o=s.out;try{
 const digest=o.prepare(s.root,s.next.checkpoint,s.next.wire);
 for(const relay of [{read:()=>{throw Error('offline')},cas:()=>true},{read:()=>s.first.wire,cas:()=>true}]){
 assert.throws(()=>o.publish(s.root,s.next.checkpoint,relay));assert.deepEqual(o.inspectFromHarness(),{anchor:s.root,pendingDigest:digest});
 }
 assert.equal(o.publish(s.root,s.next.checkpoint,s.relay).sequence,1);
 }finally{o.close()}
});
test('tamper, truncation, fork, skipped version and wrong company fail without overwrite',t=>{
 const s=setup(t),o=s.out;try{
 const corrupted=Buffer.from(s.next.wire);corrupted[corrupted.length-1]^=1;
 assert.throws(()=>o.prepare(s.root,s.next.checkpoint,corrupted));
 assert.throws(()=>o.prepare(s.root,s.next.checkpoint,s.first.wire));
 const fork=s.epochs.seal(s.next.checkpoint,{companyId:a,sequence:1,parentDigest:s.root.digest},Buffer.from('fork'));
 const digest=o.prepare(s.root,fork.checkpoint,s.next.wire);
 assert.throws(()=>o.prepare(s.root,fork.checkpoint,fork.wire));
 for(const bytes of [corrupted,s.next.wire.subarray(0,150),fork.wire]){
 let calls=0;const bad={read:()=>Buffer.from(bytes),cas:()=>{calls++;return true}};
 assert.throws(()=>o.publish(s.root,fork.checkpoint,bad));assert.equal(calls,0);assert.deepEqual(o.inspectFromHarness(),{anchor:s.root,pendingDigest:digest});
 }
 const skip=s.epochs.seal(fork.checkpoint,{companyId:a,sequence:2,parentDigest:s.root.digest},data);
 assert.throws(()=>o.prepare(s.root,skip.checkpoint,skip.wire));
 assert.throws(()=>o.prepare({...s.root,companyId:b},skip.checkpoint,s.next.wire));
 }finally{o.close()}
});
test('two local connections CAS the pending/current state; stale caller cannot commit twice',t=>{
 const s=setup(t),o=s.out,q=s.reopen(s.root);try{
 o.prepare(s.root,s.next.checkpoint,s.next.wire);q.prepare(s.root,s.next.checkpoint,s.next.wire);
 const h=o.publish(s.root,s.next.checkpoint,s.relay);assert.throws(()=>q.publish(s.root,s.next.checkpoint,s.relay));assert.deepEqual(q.inspectFromHarness(),{anchor:h,pendingDigest:null});
 }finally{q.close();o.close()}
});
test('rotation during relay publication prevents local commit; no claim of atomic remote revocation',t=>{
 const s=setup(t),o=s.out;try{
 const digest=o.prepare(s.root,s.next.checkpoint,s.next.wire);
 const rotate={read:c=>s.relay.read(c),cas:(...args)=>{const ok=s.relay.cas(...args);s.epochs.rotateFromHarness(s.next.checkpoint);return ok}};
 assert.throws(()=>o.publish(s.root,s.next.checkpoint,rotate));assert.deepEqual(o.inspectFromHarness(),{anchor:s.root,pendingDigest:digest});
 assert.deepEqual(s.relay.read(a),s.next.wire);
 assert.throws(()=>o.publish(s.root,s.epochs.checkpointFromHarness(),s.relay));
 }finally{o.close()}
});
test('reopen refuses stale approved anchor after local commit; exact latest is accepted',t=>{
 const s=setup(t),o=s.out;o.prepare(s.root,s.next.checkpoint,s.next.wire);const h=o.publish(s.root,s.next.checkpoint,s.relay);o.close();
 assert.throws(()=>s.reopen(s.root));const q=s.reopen(h);try{assert.deepEqual(q.inspectFromHarness(),{anchor:h,pendingDigest:null})}finally{q.close()}
});
